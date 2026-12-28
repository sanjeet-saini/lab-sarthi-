"use client";
import {useRouter} from "next/navigation";
import {ageFields} from "@/lib/patient-age";
import {ScanTube,shareNativeReport,useAndroid} from "./native-mobile";
import { AppLink } from "@/components/app-link";
import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  ArrowRight,
  Check,
  Clock,
  Search,
  Plus,
  Activity,
  FlaskConical,
  Users,
} from "lucide-react";
import { AppShell } from "./app-shell";
import { Actions, Modal, Notice, SearchSelect, type ActionItem } from "./ui";
import { RecordModal, type FormField } from "./record-form";
import { formatINR } from "@/lib/money";
import { WaDialog } from "./wa-reports";

type Person = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  gender?: string;
  ageDays?: number;
  visitCount?:number;
  address?: string | null;
  salutation?: string;
  clinic?: string | null;
  qualification?: string | null;
  registration?: string | null;
};
type Visit = {
  id: string;
  invoiceId: string;
  invoiceNumber: string;
  patientId: string;
  patientName: string;
  phone: string | null;
  ageDays: number;
  gender: string;
  stage: string;
  priority: string;
  reviewNote: string | null;
  createdAt: string;
  totalPaise: string;
  paidPaise: string;
  duePaise: string;
  status: string;
  tests: string[];
  samples: {
    id: string;
    sampleType: string;
    receivedAt?: string | null;
    accession: string | null;
    status: string;
    createdAt: string;
  }[];
  report: {
    id: string;
    token: string;
    revoked: boolean;
    approvedAt: string;
  } | null;
};
export type WorkspaceData = {
  page:number;hasNext:boolean;historyPage:number;historyNext:boolean;filters:Record<string,string>;
  visits: Visit[];
  patients: Person[];
  doctors: Person[];
  tests: {
    id: string;
    name: string;
    code: string;
    pricePaise: string;
    sampleType: string;
  }[];
  counts: Record<string, number>;
  today: Record<string, number>;
  todayPayments: { mode: string; amountPaise: string }[];
  permissions: string[];
  wallet: { balancePaise: string; lowBalancePaise: string } | null;
  setup: Record<string, boolean>;
};
const stageNames: Record<string, string> = {
  payment_pending: "Payment pending",
  sample_collection: "Sample collection",
  results_entry: "Results entry",
  pathologist_review: "Pathologist review",
  report_ready: "Report ready",
  delivered: "Delivered",
  cancelled: "Cancelled",
};
const sectionNames: Record<string, string> = {
  overview: "A clear view of your day",
  workflow: "Workflow queue",
  samples: "Sample collection",
  "reports/entry": "Result entry",
  "reports/review": "Pathologist review",
  reports: "Reports",
  patients: "Patients",
  doctors: "Doctors",
  billing: "Billing",
};
const sectionIntro: Record<string, string> = {
  overview: "Care moves better when everything is in flow.",
  workflow: "Every patient, every step. Nothing lost between teams.",
  samples: "Oldest first. Collect, label, and keep the work moving.",
  "reports/entry": "Collected samples, ready for your findings.",
  "reports/review": "Reports awaiting a careful final check.",
  reports: "Approved reports, ready to reach your patients.",
  patients: "Familiar faces and a complete visit history.",
  doctors: "The people who connect patients to your care.",
  billing: "Bills, payments and balances, clearly accounted for.",
};
export function Workspace({
  data,
  section,
  user,
  lab,
  appUrl,
}: {
  data: WorkspaceData;
  section: string;
  user: { name: string; labRole: string };
  lab: { name: string };
  appUrl: string;
}) {
  const android=useAndroid();
  const [waCase,setWaCase]=useState("");
  const [selected,selectCases]=useState<string[]>([]);
  const [loggedOut,setLoggedOut]=useState(false);
  useEffect(()=>{if(section==="overview")void fetch("/api/whatsapp?view=status").then(r=>r.json()).then(r=>setLoggedOut(r.status==="logged_out")).catch(()=>{});},[section]);
  const [catalogTests, setCatalogTests] = useState(data.tests);
  const router=useRouter();
  function navigate(changes: Record<string, string>) {
    const params = new URLSearchParams(location.search);
    for (const [key, value] of Object.entries(changes)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    router.replace(location.pathname + "?" + params, { scroll: false });
  }
  const [query, setQuery] = useState(data.filters.q??"");
  useEffect(() => {
    if (query === (data.filters.q ?? "")) return;
    const timer = setTimeout(() => navigate({ q: query, page: "1" }), 250);
    return () => clearTimeout(timer);
  }, [query, data.filters.q]);
  const [scannedTube,setScannedTube]=useState("");
  const [sampleStatus, setSampleStatus] = useState(data.filters.sampleStatus??"pending");
  const [stage, setStage] = useState(data.filters.stage??"all");
  const [priority, setPriority] = useState(data.filters.priority??"all");
  const [notice, setNotice] = useState("");
  const [history, setHistory] = useState<Person | null>(null);
  const [addTests, setAddTests] = useState<Visit | null>(null);
  const [testIds, setTestIds] = useState<string[]>([]);
  const [modal, setModal] = useState<{
    title: string;
    endpoint: string;
    action: string;
    fields: FormField[];
    initial: Record<string, string>;
    extra?: Record<string, unknown>;
    onSaved?: (result: WorkspaceData["tests"][number]) => void;
  } | null>(null);
  const can = (p: string) => data.permissions.includes(p);
  async function request(endpoint: string, body: unknown) {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    return result;
  }
  async function searchTests(query: string) {
    try {
      const response = await fetch("/api/records?kind=test&q=" + encodeURIComponent(query));
      if (!response.ok) throw Error("Unable to search tests.");
      const found: WorkspaceData["tests"] = await response.json();
      setCatalogTests(current => [...new Map([...current, ...found].map(t => [t.id, t])).values()]);
    } catch {
      setNotice("Unable to search tests. Try again.");
    }
  }
  function mutate(endpoint: string, body: unknown) {
    request(endpoint, body)
      .then(() => location.reload())
      .catch((e) => setNotice(e.message));
  }
  function open(
    title: string,
    endpoint: string,
    action: string,
    fields: FormField[],
    initial: Record<string, string>,
    extra?: Record<string, unknown>,
    onSaved?: (result: WorkspaceData["tests"][number]) => void,
  ) {
    setModal({ title, endpoint, action, fields, initial, extra, onSaved });
  }
  const visitActions = (v: Visit): ActionItem[] => {
    const actions: ActionItem[] = [];
    if (can("invoices.manage"))
      actions.push(
        {
          label: "Print A4 receipt",
          href: `/api/print/receipt/${v.invoiceId}?paper=a4`,
        },
        {
          label: "Print 80 mm receipt",
          href: `/api/print/receipt/${v.invoiceId}?paper=80mm`,
        },
      );
    if (can("samples.collect") && v.stage === "sample_collection")
      actions.push({ label: "Collect samples", href: "/samples" });
    if (can("test-results.enter") && v.stage === "results_entry")
      actions.push({ label: "Enter results", href: `/reports/entry/${v.id}` });
    if (can("reviews.approve") && v.stage === "pathologist_review")
      actions.push({
        label: "Review results",
        href: `/reports/review/${v.id}`,
      });
    if (v.report && !v.report.revoked) {

      actions.push(
        { label: "View verification", href: `/r/${v.report.token}` },
        { label: "Download PDF", href: `/r/${v.report.token}/pdf` },
      );
      const reportToken=v.report.token;
      if(android && can("reports.send")) actions.push({label:"Share report PDF",onClick:()=>void shareNativeReport(reportToken).catch(()=>setNotice("Could not share this PDF. Please reconnect and try again."))});
      if (can("reports.send")) {
        actions.push({label:"Send on WhatsApp",onClick:()=>setWaCase(v.id)});
        if (v.stage === "report_ready")
          actions.push({
            label: "Mark delivered",
            onClick: () =>
              mutate("/api/workflow", { action: "deliver", caseId: v.id }),
          });
        actions.push({
          label: "Revoke report link",
          onClick: () =>
            open(
              "Revoke report link",
              "/api/workflow",
              "revoke",
              [
                {
                  key: "confirmation",
                  label: "Type REVOKE to confirm",
                  required: true,
                },
              ],
              {},
              { reportId: v.report!.id },
            ),
        });
      }
    }
    if (can("invoices.manage") && v.status !== "cancelled") {
      if (BigInt(v.duePaise) > 0n)
        actions.push({
          label: "Collect due",
          onClick: () =>
            open(
              "Collect balance due",
              "/api/billing",
              "collect-due",
              [
                {
                  key: "amount",
                  label: "Amount received (₹)",
                  kind: "money",
                  required: true,
                },
                {
                  key: "mode",
                  label: "Payment mode",
                  kind: "select",
                  options: ["cash", "upi", "card"].map((id) => ({
                    id,
                    name: id.toUpperCase(),
                  })),
                },
              ],
              {
                amount: `${BigInt(v.duePaise) / 100n}.${(BigInt(v.duePaise) % 100n).toString().padStart(2, "0")}`,
                mode: "cash",
              },
              { invoiceId: v.invoiceId, idempotencyKey: crypto.randomUUID() },
            ),
        });
      if (!v.report)
        actions.push({
          label: "Add tests to bill",
          onClick: () => {
            setAddTests(v);
            setTestIds([]);
          },
        });
      actions.push({
        label: "Cancel invoice",
        onClick: () =>
          open(
            "Cancel invoice",
            "/api/billing",
            "cancel",
            [
              {
                key: "reason",
                label: "Reason",
                kind: "textarea",
                required: true,
                help: "Wallet credit is refunded only for tests whose sample is not collected.",
              },
            ],
            {},
            { invoiceId: v.invoiceId },
          ),
      });
    }
    if (can("workflow.manage") && v.stage !== "cancelled")
      actions.push({
        label: "Set priority",
        onClick: () =>
          open(
            "Case priority",
            "/api/workflow",
            "priority",
            [
              {
                key: "priority",
                label: "Priority",
                kind: "select",
                required: true,
                options: [
                  { id: "routine", name: "Routine" },
                  { id: "urgent", name: "Urgent" },
                ],
              },
            ],
            { priority: v.priority },
            { caseId: v.id },
          ),
      });
    return actions.length
      ? actions
      : [{ label: "No available actions", disabled: true }];
  };
  const visits=data.visits;
  const personFields: FormField[] = [
    {
      key: "name",
      label: section === "doctors" ? "Doctor name" : "Patient name",
      required: true,
    },
    { key: "phone", label: "Mobile", kind: "phone" },
    { key: "email", label: "Email", kind: "email" },
    ...(section === "doctors"
      ? [
          { key: "clinic", label: "Clinic" },
          { key: "qualification", label: "Qualification" },
          { key: "registration", label: "Registration number" },
        ]
      : [
          {
            key: "gender",
            label: "Gender",
            kind: "select" as const,
            required: true,
            options: [
              { id: "M", name: "Male" },
              { id: "F", name: "Female" },
              { id: "O", name: "Other" },
            ],
          },
          ...["years","months","days"].map((key,i)=>({key,label:"Age ("+key+")",kind:"number" as const,min:0,max:[150,11,34][i],required:true})),
          { key: "address", label: "Address" },
        ]),
  ];
  const count = (stage: string) => data.counts[stage] ?? 0;
  const todayTotal = Object.values(data.today).reduce((s, n) => s + n, 0);
  const visitTable = (rows: Visit[]) => (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Patient / bill</th>
            <th>Tests</th>
            <th>{section === "billing" ? "Amount" : "Progress"}</th>
            <th>{section === "billing" ? "Payment status" : "Priority"}</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((v) => (
            <tr key={v.id} data-case-id={v.id} data-invoice-id={v.invoiceId}>
              <td>
                {section==="reports" && can("reports.send") && v.report && !v.report.revoked && new Date(v.report.approvedAt).toLocaleDateString("en-IN",{timeZone:"Asia/Kolkata"})===new Date().toLocaleDateString("en-IN",{timeZone:"Asia/Kolkata"}) && <label className="wa-case-select"><input type="checkbox" aria-label={"Select "+v.patientName} checked={selected.includes(v.id)} onChange={e=>selectCases(e.target.checked?[...selected,v.id]:selected.filter(id=>id!==v.id))}/> Select</label>}
                <strong>{v.patientName}</strong>
                <small>
                  {v.invoiceNumber} · {v.phone ?? "No mobile"}
                </small>
                <small>
                  {new Date(v.createdAt).toLocaleDateString("en-IN", {
                    timeZone: "Asia/Kolkata",
                  })}
                </small>
              </td>
              <td>
                {v.tests.join(", ")}
                {v.reviewNote && (
                  <small className="review-note">
                    Review note: {v.reviewNote}
                  </small>
                )}
              </td>
              <td>
                {section === "billing" ? (
                  <>
                    <strong>{formatINR(BigInt(v.totalPaise))}</strong>
                    <small>Due {formatINR(BigInt(v.duePaise))}</small>
                  </>
                ) : (
                  <span
                    className={`badge ${v.stage === "payment_pending" ? "warn" : v.stage === "cancelled" ? "danger" : ""}`}
                  >
                    {v.report?.revoked
                      ? "Link revoked"
                      : (stageNames[v.stage] ?? v.stage)}
                  </span>
                )}
              </td>
              <td>
                <span
                  className={`badge ${v.priority === "urgent" ? "warn" : ""}`}
                >
                  {section === "billing" ? v.status : v.priority}
                </span>
              </td>
              <td>
                <Actions items={visitActions(v)} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
  return (
    <AppShell
      name={user.name}
      role={user.labRole}
      labName={lab.name}
      title={sectionNames[section]}
      subtitle={sectionIntro[section]}
      section={section === "overview" ? "/" : `/${section}`}
    >
      {waCase && <WaDialog caseId={waCase} close={()=>setWaCase("")}/>}
      {loggedOut && <p className="notice">WhatsApp disconnected. {can("settings.manage")?<AppLink href="/settings/whatsapp">Scan again in Settings</AppLink>:"Ask the lab owner to reconnect."}</p>}
      {section==="reports" && can("reports.send") && <div className="toolbar"><AppLink className="button" href="/reports/whatsapp">WhatsApp delivery log</AppLink><button disabled={!selected.length} onClick={async()=>{try{await request("/api/whatsapp",{action:"bulk",cases:selected,roles:["patient","doctor"]});setNotice("Selected reports added to the delivery log.");selectCases([]);}catch(err){setNotice((err as Error).message)}}}>Send all approved today ({selected.length} selected)</button></div>}
      <Notice message={notice} error />
      {data.wallet &&
        BigInt(data.wallet.balancePaise) <=
          BigInt(data.wallet.lowBalancePaise) && (
          <div className="notice" style={{ marginBottom: 20 }}>
            Your wallet is running low.{" "}
            <AppLink href="/settings/wallet">
              Request a top-up <ArrowUpRight size={12} />
            </AppLink>
          </div>
        )}
      {section === "overview" ? (
        <>
          <div className="cards">
            <div className="stat-card">
              <span className="stat-title">Registered today</span>
              <strong>{todayTotal.toString().padStart(2, "0")}</strong>
              <small>Every patient, accounted for</small>
            </div>
            <div className="stat-card">
              <span className="stat-title">Awaiting collection</span>
              <strong>
                {count("sample_collection").toString().padStart(2, "0")}
              </strong>
              <small>The next step in care</small>
            </div>
            <div className="stat-card">
              <span className="stat-title">Pending review</span>
              <strong>
                {count("pathologist_review").toString().padStart(2, "0")}
              </strong>
              <small>Ready for a final check</small>
            </div>
            <div className="stat-card accent">
              <span className="stat-title">
                {data.wallet ? "Wallet balance" : "Reports ready"}
              </span>
              <strong>
                {data.wallet
                  ? formatINR(BigInt(data.wallet.balancePaise))
                  : count("report_ready").toString().padStart(2, "0")}
              </strong>
              <small>
                {data.wallet
                  ? "Prepaid. No monthly fee."
                  : "Ready to reach your patients"}
              </small>
            </div>
          </div>
          <div className="grid-two">
            <section className="panel">
              <div className="section-heading">
                <div>
                  <h2>Keep care moving</h2>
                  <p>Your team’s work, in one clear flow.</p>
                </div>
                <Activity size={20} color="var(--accent)" />
              </div>
              <div className="work-steps">
                {[
                  ["sample_collection", "/samples", "01"],
                  ["results_entry", "/reports/entry", "02"],
                  ["pathologist_review", "/reports/review", "03"],
                  ["report_ready", "/reports", "04"],
                ].map(([stage, href, index]) => (
                  <AppLink key={stage} href={href}>
                    <span>{index}</span>
                    <div>
                      <strong>{stageNames[stage]}</strong>
                      <small>{count(stage)} waiting</small>
                    </div>
                    <ArrowRight size={17} />
                  </AppLink>
                ))}
              </div>
            </section>
            <section className="panel">
              <div className="section-heading">
                <div>
                  <h2>Make it your lab</h2>
                  <p>
                    {Object.values(data.setup).filter(Boolean).length} of{" "}
                    {Object.keys(data.setup).length} essentials complete
                  </p>
                </div>
                <span className="setup-ring">
                  {Math.round(
                    (Object.values(data.setup).filter(Boolean).length /
                      Object.keys(data.setup).length) *
                      100,
                  )}
                  %
                </span>
              </div>
              <div className="setup-list">
                {[
                  ["labInfo", "Lab information", "/settings/lab"],
                  ["letterhead", "Letterhead and print", "/settings/print"],
                  ["signatures", "Report signatories", "/settings/signatories"],
                  ["prices", "Review test prices", "/tests"],
                  [
                    "firstPatient",
                    "Register your first patient",
                    "/patients/register",
                  ],
                ].map(([key, label, href]) => (
                  <AppLink key={key} href={href}>
                    <span className={data.setup[key] ? "checked" : ""}>
                      {data.setup[key] ? <Check size={12} /> : null}
                    </span>
                    {label}
                    <ArrowUpRight size={13} />
                  </AppLink>
                ))}
              </div>
            </section>
          </div>
          <section className="panel" style={{ marginTop: 24 }}>
            <div className="section-heading">
              <div>
                <h2>Recent patients</h2>
                <p>A little context for what comes next.</p>
              </div>
              <AppLink href="/workflow">
                View queue <ArrowUpRight size={13} />
              </AppLink>
            </div>
            {data.visits.length ? (
              visitTable(data.visits.slice(0, 6))
            ) : (
              <div className="empty-state">
                <Users size={30} />
                <h3>Your first patient starts the story</h3>
                <p>Register a patient to bring your workspace to life.</p>
              </div>
            )}
          </section>
        </>
      ) : (
        <section className="panel">
          <div className="section-heading">
            <div>
              <h2>
                {section === "samples"
                  ? "Collection queue"
                  : sectionNames[section]}
              </h2>
              <p>
                {section === "samples"
                  ? "Oldest pending samples appear first."
                  : section === "billing"
                    ? "Collect dues, print receipts or update a bill through Actions."
                    : "Search by name, mobile or bill number."}
              </p>
            </div>
            {section === "doctors" && (
              <button
                className="primary"
                onClick={() =>
                  open(
                    "Add doctor",
                    "/api/records",
                    "create",
                    personFields,
                    {},
                    { kind: "doctor" },
                  )
                }
              >
                <Plus size={16} />
                Add doctor
              </button>
            )}
          </div>
          <div className="toolbar">
            <div className="search-input">
              <Search size={16} />
              <input
                aria-label="Search records"
                placeholder="Search name, mobile or bill…"
                value={query}
                onChange={(e) => {setScannedTube("");setQuery(e.target.value);}}
              />
            </div>
            {["workflow", "billing", "reports", "samples"].includes(
              section,
            ) && (
              <SearchSelect
                label="Stage"
                value={stage}
                onChange={value=>{setStage(value);navigate({stage:value,page:"1"});}}
                options={[
                  { id: "all", name: "All stages" },
                  ...Object.entries(stageNames).map(([id, name]) => ({
                    id,
                    name,
                  })),
                ]}
              />
            )}
            {section==="samples" && <ScanTube onError={setNotice} onScan={value=>{setScannedTube(value);setQuery(value);setSampleStatus("all");setStage("all");setPriority("all");navigate({q:value,page:"1",stage:"all",priority:"all",sampleStatus:"all"});}}/>}
            {section === "samples" && (
              <SearchSelect
                label="Sample status"
                value={sampleStatus}
                onChange={value=>{setSampleStatus(value);navigate({sampleStatus:value,page:"1"});}}
                options={[
                  { id: "pending", name: "Pending" },
                  { id: "collected", name: "Collected" },
                  { id: "all", name: "All samples" },
                ]}
              />
            )}
            <SearchSelect
              label="Priority"
              value={priority}
              onChange={value=>{setPriority(value);navigate({priority:value,page:"1"});}}
              options={[
                { id: "all", name: "All priorities" },
                { id: "routine", name: "Routine" },
                { id: "urgent", name: "Urgent" },
              ]}
            />
          </div>
          {section === "patients" || section === "doctors" ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Contact</th>
                    <th>{section === "doctors" ? "Clinic" : "Visits"}</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {(section === "patients" ? data.patients : data.doctors)
                    .map((p) => (
                      <tr key={p.id}>
                        <td>
                          <strong>{p.name}</strong>
                          <small>{p.qualification}</small>
                        </td>
                        <td>
                          {p.phone ?? "—"}
                          <small>{p.email}</small>
                        </td>
                        <td>
                          {section === "doctors"
                            ? (p.clinic ?? "—")
                            : p.visitCount??0}
                        </td>
                        <td>
                          <Actions
                            items={[
                              ...(section === "patients"
                                ? [
                                    {
                                      label: "View history",
                                      onClick: () => {setHistory(p);navigate({history:p.id,hp:'1'})},
                                    },
                                  ]
                                : []),
                              {
                                label: "Edit details",
                                disabled:
                                  section === "patients" &&
                                  !can("patients.edit"),
                                onClick: () =>
                                  open(
                                    section === "doctors"
                                      ? "Edit doctor"
                                      : "Edit patient",
                                    "/api/records",
                                    "update",
                                    personFields,
                                    Object.fromEntries(
                                      Object.entries({...p,...ageFields(p.ageDays??0)}).map(([k, v]) => [
                                        k,
                                        String(v ?? ""),
                                      ]),
                                    ),
                                    {
                                      id: p.id,
                                      kind:
                                        section === "patients"
                                          ? "patient"
                                          : "doctor",
                                    },
                                  ),
                              },
                            ]}
                          />
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          ) : section === "samples" ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Patient / bill</th>
                    <th>Sample</th>
                    <th>Accession</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visits
                    .filter((v) => v.stage !== "cancelled")
                    .flatMap((v) => v.samples.map((s) => ({ v, s })))
                    .filter(
                      ({ s }) =>
                        (!scannedTube || s.accession?.toLowerCase()===scannedTube.toLowerCase()) && (sampleStatus === "all" || s.status === sampleStatus),
                    )
                    .sort((a, b) => a.s.createdAt.localeCompare(b.s.createdAt))
                    .map(({ v, s }) => (
                      <tr key={s.id} data-case-id={v.id}>
                        <td>
                          <strong>{v.patientName}</strong>
                          <small>{v.invoiceNumber}</small>
                        </td>
                        <td>{s.sampleType}</td>
                        <td>{s.accession ?? "Assigned on collection"}</td>
                        <td>
                          <span className="badge">{s.status}</span>
                        </td>
                        <td>
                          <Actions
                            items={
                              s.status === "pending"
                                ? [
                                    {
                                      label: "Collect sample",
                                      disabled: v.stage === "payment_pending",
                                      onClick: () =>
                                        mutate("/api/results", {
                                          action: "collect",
                                          sampleId: s.id,
                                        }),
                                    },
                                  ]
                                : [
                                    ...(!s.receivedAt && ["sample_collection", "results_entry", "pathologist_review"].includes(v.stage) ? [{
                                      label: "Mark received at lab",
                                      onClick: () => mutate("/api/results", {action: "receive", sampleId: s.id}),
                                    }] : []),
                                    {
                                      label: "Print barcode label",
                                      href: `/api/print/label/${s.id}`,
                                    },
                                  ]
                            }
                          />
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          ) : visits.length ? (
            visitTable(visits)
          ) : (
            <div className="empty-state">
              <Clock size={28} />
              <h3>All clear here</h3>
              <p>Cases will appear when they reach this stage.</p>
            </div>
          )}
          <nav className="form-actions" aria-label="List pages"><button disabled={data.page<=1} onClick={()=>navigate({page:String(data.page-1)})}>Previous page</button><span>Page {data.page}</span><button disabled={!data.hasNext} onClick={()=>navigate({page:String(data.page+1)})}>Next page</button></nav>
          {section === "billing" && data.todayPayments.length > 0 && (
            <div className="collection-summary">
              <h3>Collected today</h3>
              <div className="metrics-inline">
                {["cash", "upi", "card"].map((mode) => (
                  <div key={mode}>
                    <strong>
                      {formatINR(
                        data.todayPayments
                          .filter((p) => p.mode === mode)
                          .reduce((sum, p) => sum + BigInt(p.amountPaise), 0n),
                      )}
                    </strong>
                    <span>{mode.toUpperCase()}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}
      {history && (
        <Modal
          title={`Visit history · ${history.name}`}
          onClose={() => {setHistory(null);navigate({history:'',hp:''})}}
        >
          {visitTable(data.visits.filter((v) => v.patientId === history.id))}<button disabled={data.historyPage<=1} onClick={()=>navigate({hp:String(data.historyPage-1)})}>Previous visits</button><button disabled={!data.historyNext} onClick={()=>navigate({hp:String(data.historyPage+1)})}>More visits</button>
        </Modal>
      )}
      {addTests && (
        <Modal
          title="Add tests to existing bill"
          onClose={() => setAddTests(null)}
        >
          <div className="stack">
            <SearchSelect
              label="Test"
              onSearch={searchTests}
              onAdd={() =>
                open(
                  "Create test",
                  "/api/records",
                  "create",
                  [
                    { key: "name", label: "Test name", required: true },
                    { key: "code", label: "Code", required: true },
                    {
                      key: "sampleType",
                      label: "Sample type",
                      kind: "select",
                      required: true,
                      options: [
                        "Blood",
                        "Serum",
                        "Plasma",
                        "Urine",
                        "Stool",
                        "Semen",
                      ].map((id) => ({ id, name: id })),
                    },
                    {
                      key: "price",
                      label: "Price (₹)",
                      kind: "money",
                      required: true,
                    },
                  ],
                  { sampleType: "Blood", price: "0" },
                  { kind: "test" },
                  (result) => {
                    setCatalogTests((t) => [result, ...t]);
                    setTestIds((t) => [...t, result.id]);
                  },
                )
              }
              multiple
              value={testIds}
              onChange={(id) =>
                setTestIds((ids) =>
                  ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id],
                )
              }
              options={catalogTests.map((t) => ({
                id: t.id,
                name: t.name,
                detail: `${t.code} · ${formatINR(BigInt(t.pricePaise))}`,
              }))}
            />
            <div className="form-actions">
              <button
                onClick={() => {
                  setAddTests(null);
                  setTestIds([]);
                }}
              >
                Cancel
              </button>
              <button
                className="primary"
                disabled={!testIds.length}
                onClick={() =>
                  mutate("/api/billing", {
                    action: "add-tests",
                    invoiceId: addTests.invoiceId,
                    testIds,
                    idempotencyKey: crypto.randomUUID(),
                  })
                }
              >
                Save tests
              </button>
            </div>
          </div>
        </Modal>
      )}
      {modal && (
        <RecordModal
          title={modal.title}
          fields={modal.fields}
          initial={modal.initial}
          onClose={() => setModal(null)}
          onSave={async (draft) => {
            const result = await request(modal.endpoint, {
              ...modal.extra,
              ...draft,
              action: modal.action,
            });
            if (modal.onSaved) modal.onSaved(result);
            else location.reload();
          }}
        />
      )}
    </AppShell>
  );
}
