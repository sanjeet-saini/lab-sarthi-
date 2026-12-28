"use client";
import {ImportPanel} from "./import-panel";
import { CLASSIC_DISCLAIMER } from "@/lib/classic-print";
import { LivePrintPreview } from "./live-print-preview";
import { AppLink } from "@/components/app-link";
import { useState } from "react";
import {
  Check,
  FileImage,
  Plus,
  Search,
  ShieldCheck,
  Upload,
  UserRound,
} from "lucide-react";
import type { SettingsData } from "@/server/settings";
import {
  ALL_PERMISSIONS,
  DEFAULT_PERMISSIONS,
  type Permission,
} from "@/server/auth/permissions";
import { AppShell } from "./app-shell";
import { Actions, Modal, Notice, SearchSelect } from "./ui";
import { RecordModal, type FormField } from "./record-form";

const tabs = [
  ["lab", "Lab information"],
  ["import", "Import"],
  ["branding", "Branding"],
  ["whatsapp", "WhatsApp"],
  ["print", "Print & signatures"],
  ["tests", "Tests"],
  ["staff", "Staff"],
  ["roles", "Roles & permissions"],
  ["activity", "Activity"],
] as const;
const imageUrl = (path: string) =>
  `/api/files/${path.replace(/^uploads\//, "")}`;
const roleOptions = ["owner", "reception", "technician", "pathologist"].map(
  (id) => ({ id, name: id[0].toUpperCase() + id.slice(1) }),
);
const boolOptions = [
  { id: "true", name: "Enabled" },
  { id: "false", name: "Disabled" },
];
type SafeStaff = SettingsData["staff"][number];

async function callSettings(
  action: string,
  input: Record<string, unknown>,
  id?: string,
) {
  const response = await fetch("/api/settings", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action, input, id }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Unable to save settings");
  return data;
}
function AssetEditor({
  title,
  initial,
  onSave,
}: {
  title: string;
  initial: string;
  onSave: (path: string) => Promise<void>;
}) {
  const [path, setPath] = useState(initial);
  const [savedPath, setSavedPath] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function upload(file: File | undefined) {
    if (!file) return;
    if (
      !["image/png", "image/jpeg"].includes(file.type) ||
      file.size > 8 * 1024 * 1024
    ) {
      setMessage("Choose a PNG or JPEG image of at most 8 MB");
      return;
    }
    setBusy(true);
    try {
      const form = new FormData();
      form.set("file", file);
      const response = await fetch("/api/settings/upload", {
        method: "POST",
        body: form,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setPath(result.path);
      setMessage("Preview ready. Save to apply this image.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to upload");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel">
      <div className="section-heading">
        <div>
          <h2>{title}</h2>
          <p>PNG or JPEG, up to 8 MB. Images are private to your lab.</p>
        </div>
        <FileImage size={22} />
      </div>
      {path ? (
        <img
          src={imageUrl(path)}
          alt={`${title} preview`}
          style={{
            maxWidth: "100%",
            maxHeight: 260,
            objectFit: "contain",
            display: "block",
            marginBottom: 18,
            borderRadius: 8,
          }}
        />
      ) : (
        <div className="empty-state">
          <Upload size={28} style={{ margin: "0 auto 12px", opacity: 0.5 }} />
          <p>No image uploaded yet.</p>
        </div>
      )}
      <label>
        Choose image
        <input
          type="file"
          accept="image/png,image/jpeg"
          disabled={busy}
          onChange={(event) => {
            void upload(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
      </label>
      <Notice message={message} />
      <div className="form-actions" style={{ marginTop: 18 }}>
        <button
          type="button"
          onClick={() => {
            setPath(savedPath);
            setMessage("");
          }}
          disabled={busy}
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={() => {
            setPath("");
            setMessage("Save to remove the current image.");
          }}
          disabled={busy || !path}
        >
          Remove image
        </button>
        <button
          type="button"
          className="primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await onSave(path);
              setSavedPath(path);
              setMessage("Image saved.");
            } catch (error) {
              setMessage(
                error instanceof Error ? error.message : "Unable to save",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          Save
        </button>
      </div>
    </section>
  );
}

export function SettingsWorkspace({
  data,
  user,
  section = "lab",
}: {
  data: SettingsData;
  user: { name: string; role: string };
  section?: string;
}) {
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [staff, setStaff] = useState(data.staff);
  const [role, setRole] = useState("reception");
  const [permissionQuery, setPermissionQuery] = useState("");
  const [modal, setModal] = useState<{
    title: string;
    action: string;
    fields: FormField[];
    initial?: Record<string, string>;
    id?: string;
  } | null>(null);
  const [signatory, setSignatory] = useState<Record<string, string> | null>(
    null,
  );
  const [inlineStaff, setInlineStaff] = useState(false);
  const [signatureBusy, setSignatureBusy] = useState(false);
  const title = tabs.find(([id]) => id === section)?.[1] ?? "Lab settings";
  const settings = data.settings;
  const staffFields: FormField[] = [
    { key: "name", label: "Full name", required: true },
    { key: "email", label: "Email", kind: "email", required: true },
    { key: "phone", label: "Mobile", kind: "phone" },
    {
      key: "labRole",
      label: "Role",
      kind: "select",
      required: true,
      options: roleOptions,
    },
  ];
  function open(
    title: string,
    action: string,
    fields: FormField[],
    initial: Record<string, string> = {},
    id?: string,
  ) {
    setModal({ title, action, fields, initial, id });
  }
  async function save(
    action: string,
    draft: Record<string, string>,
    id?: string,
  ) {
    const input: Record<string, unknown> = { ...draft, ...(id ? { id } : {}) };
    for (const field of [
      "testPages","showFlags","showPanel","departmentPages","compact","includeSummary",
      "allowSinglePersonApproval","requirePayment",
      "header",
      "footer",
      "qr",
      "barcode",
      "colours",
      "method",
      "combined",
      "collectionTime",
      "tat",
      "alwaysPrint",
      "active",
      "enabled",
      "billOfSupply",
    ])
      if (field in input) input[field] = input[field] === "true";
    for (const field of ["topMm", "bottomMm", "labelWidth", "labelHeight", "letterheadHeight", "footerHeight"])
      if (field in input) input[field] = Number(input[field]);
    const result = await callSettings(action, input);
    if (result.inviteDelivery === "pending") {
      setNotice(
        "Saved. Invitation delivery is pending. Check email settings and resend the invitation.",
      );
      if (action === "invite-staff") setStaff((rows) => [...rows, result]);
    } else location.reload();
  }
  const filteredStaff = staff.filter((row) =>
    `${row.name} ${row.phone ?? ""} ${row.email} ${row.labRole}`
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  const currentPrint = settings.print;
  const isClassic = (currentPrint.template ?? "classic") === "classic";
  function editPrint() {
    const fields: FormField[] = [
      {
        key: "template",
        label: "Template",
        kind: "select",
        options: ["classic", "modern", "classic-legacy", "letterhead"].map((id) => ({
          id,
          name: (id === "classic-legacy" ? "Classic (previous layout)" : id[0].toUpperCase() + id.slice(1)) + (id === currentPrint.previousTemplate ? " · formerly selected" : ""),
        })),
      },
      ...[["letterheadMode","Letterhead"],["footerMode","Footer paper"]].map(([key,label]) => ({
        key, label, kind: "select" as const,
        options: [...(key === "letterheadMode" ? [{id:"branded",name:"Lab logo and contact details"}] : []), {id:"image",name:"Print image"}, {id:"space",name:"Leave space for pre-printed paper"}, {id:"none",name:"None"}],
      })),
      {key:"letterheadHeight",label:"Letterhead height (mm)",kind:"number",min:0,max:55},
      {key:"footerHeight",label:"Footer paper height (mm)",kind:"number",min:0,max:55},
      {key:"accreditationNumber",label:"Accreditation number",maxLength:120},
      {
        key: "mode",
        label: "Colour mode",
        kind: "select",
        options: ["colour", "greyscale", "monochrome"].map((id) => ({
          id,
          name: id,
        })),
      },
      {
        key: "receipt",
        label: "Receipt paper",
        kind: "select",
        options: [
          { id: "a4", name: "A4" },
          { id: "80mm", name: "80 mm thermal" },
        ],
      },
      {
        key: "topMm",
        label: "Top safe area (mm)",
        kind: "number",
        min: 5,
        max: 100,
      },
      {
        key: "bottomMm",
        label: "Bottom safe area (mm)",
        kind: "number",
        min: 10,
        max: 90,
      },
      {
        key: "labelWidth",
        label: "Label width (mm)",
        kind: "number",
        min: 20,
        max: 150,
      },
      {
        key: "labelHeight",
        label: "Label height (mm)",
        kind: "number",
        min: 10,
        max: 100,
      },
      ...[
        ["header", "Generated header"],
        ["footer", "Footer"],
        ["qr", "Verification QR"],
        ["barcode", "Invoice barcode"],
        ["colours", "High / low colours"],
        ["method", "Test methods"],
        ["testPages","Start each test on a new page"],
        ["showPanel","Show booked panel name"],
        ["showFlags","Print H/L result flags"],
        ["departmentPages","New page for each department"],
        ["compact","Compact layout"],
        ["includeSummary","Include simple-words summary"],
        ["collectionTime", "Collection time"],
        ["tat", "Turnaround time"],
        ["billOfSupply", "GST Bill of Supply (SAC 999316, exempt)"],
      ].map(([key, label]) => ({
        key,
        label,
        kind: "select" as const,
        options: boolOptions,
      })),
      { key: "watermark", label: "Watermark" },
      {key:"footerLines",label:"Footer lines",kind:"textarea",maxLength:600},
      {key:"noteText",label:"Highlighted note",maxLength:180},
      {key:"noteColour",label:"Note colour (#RRGGBB)",maxLength:7},
      {
        key: "disclaimer",
        label: "Disclaimer", maxLength: 3000,
        kind: "textarea",
        wide: true,
      },
    ];
    const classicFields = ["letterheadMode","footerMode","letterheadHeight","footerHeight","accreditationNumber","testPages","showPanel","showFlags"];
    const legacyFields = ["topMm","bottomMm","header","footer","colours","method","collectionTime","tat","mode"];
    for(const field of fields) {
      if(classicFields.includes(field.key)) field.when = draft => draft.template === "classic";
      if(legacyFields.includes(field.key)) field.when = draft => draft.template !== "classic";
    }
    fields.push({key:"summaryLanguage",label:"Summary language",kind:"select",options:[{id:"en",name:"English"},{id:"hi",name:"Hindi"},{id:"both",name:"English and Hindi"}]});
    const initial: Record<string, string> = {
      summaryLanguage:currentPrint.summaryLanguage??"en",
      departmentPages:String(currentPrint.departmentPages??false),compact:String(currentPrint.compact??true),includeSummary:String(currentPrint.includeSummary??true),
      template: currentPrint.template ?? "classic",
      letterheadMode: currentPrint.letterheadMode ?? (currentPrint.letterhead ? "image" : "branded"),
      footerMode: currentPrint.footerMode ?? "none",
      letterheadHeight: String(currentPrint.letterheadHeight ?? 33.5),
      footerHeight: String(currentPrint.footerHeight ?? 8),
      accreditationNumber: currentPrint.accreditationNumber ?? settings.nabl ?? "",
      testPages: String(currentPrint.testPages ?? false),
      showFlags: String(currentPrint.showFlags ?? false),
      showPanel: String(currentPrint.showPanel ?? true),
      mode: currentPrint.mode ?? "colour",
      receipt: currentPrint.receipt ?? "a4",
      topMm: String(currentPrint.topMm ?? 16),
      bottomMm: String(currentPrint.bottomMm ?? 22),
      labelWidth: String(currentPrint.labelWidth ?? 50),
      labelHeight: String(currentPrint.labelHeight ?? 25),
      watermark: currentPrint.watermark ?? "",
      footerLines:currentPrint.footerLines??"",noteText:currentPrint.noteText??"",noteColour:currentPrint.noteColour??"#ad1929",
      disclaimer: currentPrint.disclaimer ?? CLASSIC_DISCLAIMER,
    };
    for (const key of [
      "header",
      "footer",
      "qr",
      "barcode",
      "colours",
      "combined",
    ] as const)
      initial[key] = String(currentPrint[key] ?? true);
    for (const key of [
      "method",
      "collectionTime",
      "tat",
      "billOfSupply",
    ] as const)
      initial[key] = String(currentPrint[key] ?? false);
    open("Print options", "print", fields, initial);
  }
  async function signatureUpload(file?: File) {
    if (!file || !signatory) return;
    setSignatureBusy(true);
    try {
      if (
        !["image/png", "image/jpeg"].includes(file.type) ||
        file.size > 8 * 1024 * 1024
      )
        throw new Error("Choose a PNG or JPEG image of at most 8 MB");
      const form = new FormData();
      form.set("file", file);
      const response = await fetch("/api/settings/upload", {
        method: "POST",
        body: form,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setSignatory((draft) =>
        draft ? { ...draft, image: result.path } : draft,
      );
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Unable to upload");
    } finally {
      setSignatureBusy(false);
    }
  }
  return (
    <AppShell
      name={user.name}
      role={user.role}
      labName={data.lab.name}
      section={`/settings/${section}`}
      title={title}
      subtitle="Make this workspace feel like your lab. Keep your team and reports connected."
    >
      <div className="toolbar" style={{ justifyContent: "flex-start" }}>
        {tabs.filter(([id])=>data.available.includes(id==="tests"?"tests.manage":id==="roles"||id==="staff"?"users.manage":id==="activity"?"audit.view":"settings.manage")).map(([id, label]) => (
          <AppLink
            key={id}
            className={`button ${id === section ? "primary" : ""}`}
            href={`/settings/${id}`}
          >
            {label}
          </AppLink>
        ))}
      </div>
      <Notice message={notice} />
      {section==="import"&&<ImportPanel/>}
      {section === "lab" && (
        <div className="stack">
          <section className="panel">
            <div className="section-heading">
              <div>
                <h2>Lab identity</h2>
                <p>Your contact details appear on generated report headers.</p>
              </div>
              <button
                onClick={() =>
                  open(
                    "Lab information",
                    "lab",
                    [
                      { key: "name", label: "Lab name", required: true },
                      { key: "email", label: "Email", kind: "email" },
                      { key: "phone", label: "Mobile 1", kind: "phone" },
                      { key: "phone2", label: "Mobile 2", kind: "phone" },
                      {
                        key: "address",
                        label: "Address",
                        kind: "textarea",
                        wide: true,
                      },
                      ...["gstin", "registration", "nabl", "iso"].map(
                        (key) => ({
                          key,
                          label:
                            key === "registration"
                              ? "Licence / registration number"
                              : key.toUpperCase(),
                        }),
                      ),
                      ...(user.role==="owner"?[{key:"allowSinglePersonApproval",label:"Allow single-person approval",kind:"select" as const,options:boolOptions}]:[]),
                      {
                        key: "requirePayment",
                        label: "Require full payment before collection",
                        kind: "select",
                        options: boolOptions,
                      },
                    ],
                    {
                      name: data.lab.name,
                      email: settings.email,
                      phone: settings.phone ?? "",
                      phone2: settings.phone2 ?? "",
                      address: settings.address,
                      gstin: settings.gstin ?? "",
                      registration: settings.registration ?? "",
                      nabl: settings.nabl ?? "",
                      iso: settings.iso ?? "",
                      ...(user.role==="owner"?{allowSinglePersonApproval:String(settings.allowSinglePersonApproval)}:{}),
                      requirePayment: String(settings.requirePayment),
                    },
                  )
                }
              >
                Edit details
              </button>
            </div>
            <h3>{data.lab.name}</h3>
            <p>Customer ID: {data.lab.customerCode}</p>
            <p
              className="muted"
              style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
            >
              {settings.address || "Add your lab address."}
              <br />
              {[settings.phone, settings.phone2, settings.email]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <span className="badge">
              {settings.requirePayment
                ? "Payment required before collection"
                : "Partial payments accepted"}
            </span>
          </section>
          <section className="panel">
            <div className="section-heading">
              <div>
                <h2>Company sign-in</h2>
                <p>
                  {data.companySsoConfigured
                    ? `${data.companySso?.domain} · ${settings.oidcStatus === "approved" ? "Approved" : "Pending platform approval"}`
                    : "Connect your company identity provider using its email domain."}
                </p>
              </div>
              <button
                onClick={() =>
                  open(
                    "Company sign-in",
                    "company-sso",
                    [
                      {
                        key: "domain",
                        label: "Company email domain",
                        required: true,
                      },
                      {
                        key: "issuer",
                        label: "HTTPS issuer URL",
                        required: true,
                      },
                      { key: "clientId", label: "Client ID", required: true },
                      {
                        key: "clientSecret",
                        label: "Client secret",
                        kind: "password",
                        help: "Leave empty to preserve the saved secret.",
                      },
                    ],
                    {
                      domain: data.companySso?.domain ?? "",
                      issuer: data.companySso?.issuer ?? "",
                      clientId: data.companySso?.clientId ?? "",
                      clientSecret: "",
                    },
                  )
                }
              >
                Configure
              </button>
            </div>
          </section>
        </div>
      )}
      {section === "branding" && (
        <div className="stack">
          <section className="panel">
            <div className="section-heading">
              <div>
                <h2>Your accent colour</h2>
                <p>A simple identity for your lab’s workspace.</p>
              </div>
              <button
                onClick={() =>
                  open(
                    "Accent colour",
                    "lab",
                    [
                      {
                        key: "accent",
                        label: "Colour in #RRGGBB format",
                        required: true,
                      },
                    ],
                    { accent: settings.accent },
                  )
                }
              >
                Edit colour
              </button>
            </div>
            <span
              className="badge"
              style={{ backgroundColor: settings.accent, color: "white" }}
            >
              {settings.accent}
            </span>
          </section>
          <AssetEditor
            title="Lab logo"
            initial={currentPrint.logo ?? ""}
            onSave={(path) => callSettings("print", { logo: path })}
          />
        </div>
      )}
      {section === "print" && (
        <div className="stack">
          <section className="panel">
            <div className="section-heading">
              <div>
                <h2>Report layout</h2>
                <p>
                  Choose Classic or a previous report layout. Set safe content
                  margins for your paper.
                </p>
              </div>
              <button onClick={editPrint}>Edit print options</button>
            </div>
            <div className="metrics-inline">
              <div>
                <strong style={{ textTransform: "capitalize", fontSize: 22 }}>
                  {currentPrint.template === "classic-legacy" ? "Classic (previous layout)" : currentPrint.template ?? "Classic"}
                </strong>
                <span>Report template</span>
              </div>
              <div>
                <strong style={{ fontSize: 22 }}>
                  {isClassic ? (currentPrint.letterheadMode === "none" ? 0 : currentPrint.letterheadHeight ?? 33.5) : currentPrint.topMm ?? 16} / {isClassic ? (currentPrint.footerMode && currentPrint.footerMode !== "none" ? currentPrint.footerHeight ?? 8 : 0) : currentPrint.bottomMm ?? 22} mm
                </strong>
                <span>{isClassic ? "Letterhead / footer paper" : "Top / bottom content safe area"}</span>
              </div>
              <div>
                <strong style={{ fontSize: 22 }}>
                  {currentPrint.receipt === "80mm" ? "80 mm" : "A4"}
                </strong>
                <span>Receipt paper</span>
              </div>
            </div>
            <p className="field-help">
              <AppLink className="button" href="/api/settings/preview">
                Preview current layout
              </AppLink>
            </p>
            <p className="field-help">
              Uses clearly marked sample data and the latest saved settings.
            </p>
          </section>
          <AssetEditor title="Accreditation logo" initial={currentPrint.accreditationLogo ?? ""} onSave={path => callSettings("print",{accreditationLogo:path})}/>
          <AssetEditor title="Footer image" initial={currentPrint.footerImage ?? ""} onSave={path => callSettings("print",{footerImage:path})}/>
          <AssetEditor
            title="Letterhead image (banner or A4)"
            initial={currentPrint.letterhead ?? ""}
            onSave={(path) => callSettings("print", { letterhead: path })}
          />
          <section className="panel">
            <div className="section-heading">
              <div>
                <h2>Signatories</h2>
                <p>
                  The approving pathologist and signatories marked “always
                  print” appear on the report.
                </p>
              </div>
              <button
                className="primary"
                disabled={data.signatories.length >= 4}
                onClick={() =>
                  setSignatory({
                    name: "",
                    qualification: "",
                    userId: "",
                    image: "",
                    alwaysPrint: "false",
                  })
                }
              >
                <Plus size={16} />
                Add signatory
              </button>
            </div>
            {data.signatories.length ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Qualification</th>
                      <th>Print</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.signatories.map((row) => (
                      <tr key={row.id}>
                        <td data-label="Name">
                          <strong>{row.name}</strong>
                          {row.image && (
                            <img
                              src={imageUrl(row.image)}
                              alt="Saved signature"
                              style={{
                                display: "block",
                                maxWidth: 120,
                                maxHeight: 50,
                                objectFit: "contain",
                              }}
                            />
                          )}
                        </td>
                        <td data-label="Qualification">{row.qualification}</td>
                        <td data-label="Print">
                          <span className="badge">
                            {row.alwaysPrint
                              ? "Always print"
                              : "When approving"}
                          </span>
                        </td>
                        <td>
                          <Actions
                            items={[
                              {
                                label: "Edit signatory",
                                onClick: () =>
                                  setSignatory({
                                    id: row.id,
                                    name: row.name,
                                    qualification: row.qualification,
                                    userId: row.userId ?? "",
                                    image: row.image ?? "",
                                    alwaysPrint: String(row.alwaysPrint),
                                  designation: row.designation ?? "", registration: row.registration ?? "",
                                  }),
                              },
                            ]}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="empty-state">
                <ShieldCheck size={28} style={{ margin: "0 auto 12px" }} />
                <p>
                  Add up to four signatories. A saved signature image is
                  optional.
                </p>
              </div>
            )}
          </section>
        </div>
      )}
      {section === "staff" && (
        <section className="panel">
          <div className="section-heading">
            <div>
              <h2>Your team</h2>
              <p>Invite staff by email. Each account belongs to this lab.</p>
            </div>
            <button
              className="primary"
              onClick={() =>
                open("Invite staff", "invite-staff", staffFields, {
                  labRole: "reception",
                })
              }
            >
              <Plus size={16} />
              Invite staff
            </button>
          </div>
          <div className="toolbar">
            <div className="search-input">
              <Search size={16} />
              <input
                aria-label="Search staff"
                placeholder="Search name, email or mobile…"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Contact</th>
                  <th>Role / status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredStaff.map((row) => (
                  <tr key={row.id}>
                    <td data-label="Name">
                      <strong>{row.name || "Invited colleague"}</strong>
                    </td>
                    <td data-label="Contact">
                      {row.email}
                      <small>{row.phone}</small>
                    </td>
                    <td data-label="Role">
                      <span className="badge">{row.labRole}</span>
                      <small>{row.active ? "Active" : "Inactive"}</small>
                    </td>
                    <td>
                      <Actions
                        items={[
                          {
                            label: "Edit staff",
                            onClick: () =>
                              open(
                                "Edit staff",
                                "update-staff",
                                staffFields
                                  .filter((field) => field.key !== "email")
                                  .concat({
                                    key: "active",
                                    label: "Account active",
                                    kind: "select",
                                    options: boolOptions,
                                  }),
                                {
                                  name: row.name,
                                  phone: row.phone ?? "",
                                  labRole: row.labRole ?? "reception",
                                  active: String(row.active),
                                },
                                row.id,
                              ),
                          },
                          {
                            label: "Resend invitation",
                            onClick: () => {
                              callSettings("resend-invite", {}, row.id)
                                .then((result) =>
                                  setNotice(
                                    result.inviteDelivery === "pending"
                                      ? "Invitation delivery is pending. Check email settings."
                                      : "Invitation email sent.",
                                  ),
                                )
                                .catch((error) => setNotice(error.message));
                            },
                          },
                        ]}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {section === "roles" && (
        <section className="panel">
          <div className="section-heading">
            <div>
              <h2>Fine-tune each role</h2>
              <p>
                Owners keep full access. Changes apply to every staff member
                with the selected role.
              </p>
            </div>
          </div>
          <div className="toolbar">
            <SearchSelect
              label="Staff role"
              value={role}
              onChange={setRole}
              options={roleOptions.filter((option) => option.id !== "owner")}
            />
            <div className="search-input">
              <Search size={16} />
              <input
                aria-label="Search permissions"
                placeholder="Search permissions…"
                value={permissionQuery}
                onChange={(event) => setPermissionQuery(event.target.value)}
              />
            </div>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Permission</th>
                  <th>Access</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {ALL_PERMISSIONS.filter((permission) =>
                  permission.includes(permissionQuery.toLowerCase()),
                ).map((permission) => {
                  const enabled =
                    data.permissions.find(
                      (entry) =>
                        entry.role === role && entry.permission === permission,
                    )?.enabled ??
                    DEFAULT_PERMISSIONS[role]?.includes(
                      permission as Permission,
                    ) ??
                    false;
                  return (
                    <tr key={permission}>
                      <td data-label="Permission">
                        {permission.replaceAll(".", " · ").replaceAll("-", " ")}
                      </td>
                      <td data-label="Access">
                        <span className="badge">
                          {enabled ? "Allowed" : "Not allowed"}
                        </span>
                      </td>
                      <td>
                        <Actions
                          items={[
                            {
                              label: enabled
                                ? "Disable permission"
                                : "Enable permission",
                              onClick: () =>
                                open(
                                  "Change role permission",
                                  "role",
                                  [
                                    {
                                      key: "role",
                                      label: "Role",
                                      kind: "select",
                                      options: roleOptions.filter(
                                        (option) => option.id !== "owner",
                                      ),
                                    },
                                    {
                                      key: "permission",
                                      label: "Permission",
                                      kind: "select",
                                      options: ALL_PERMISSIONS.map((id) => ({
                                        id,
                                        name: id,
                                      })),
                                    },
                                    {
                                      key: "enabled",
                                      label: "Access",
                                      kind: "select",
                                      options: boolOptions,
                                    },
                                  ],
                                  {
                                    role,
                                    permission,
                                    enabled: String(!enabled),
                                  },
                                ),
                            },
                          ]}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {section === "activity" && (
        <section className="panel">
          <div className="section-heading">
            <div>
              <h2>Activity log</h2>
              <p>A permanent history of the latest 200 actions in your lab.</p>
            </div>
          </div>
          <div className="toolbar">
            <div className="search-input">
              <Search size={16} />
              <input
                aria-label="Search activity"
                placeholder="Search activity…"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
          </div>
          {data.activity.length ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Action</th>
                    <th>Staff member</th>
                  </tr>
                </thead>
                <tbody>
                  {data.activity
                    .filter((entry) =>
                      entry.action.toLowerCase().includes(query.toLowerCase()),
                    )
                    .map((entry) => (
                      <tr key={entry.id}>
                        <td data-label="When">
                          {new Date(entry.createdAt).toLocaleString("en-IN", {
                            timeZone: "Asia/Kolkata",
                          })}
                        </td>
                        <td data-label="Action">
                          {entry.action
                            .replaceAll(".", " · ")
                            .replaceAll("_", " ")}
                        </td>
                        <td data-label="Staff member">
                          {staff.find((person) => person.id === entry.userId)
                            ?.name || "Authorised administrator"}
                            {entry.impersonatedBy && <small>Signed in by administrator {entry.impersonatedBy}</small>}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty-state">
              <p>Actions will appear here as your lab starts working.</p>
            </div>
          )}
        </section>
      )}
      {modal && (
        <RecordModal
          preview={
            modal.action === "print"
              ? (draft) => <LivePrintPreview draft={draft} />
              : undefined
          }
          title={modal.title}
          fields={modal.fields}
          initial={modal.initial}
          onClose={() => setModal(null)}
          onSave={(draft) => save(modal.action, draft, modal.id)}
        />
      )}
      {signatory && (
        <Modal
          title={signatory.id ? "Edit signatory" : "Add signatory"}
          onClose={() => setSignatory(null)}
        >
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              setSignatureBusy(true);
              try {
                await callSettings("signatory", {
                  ...signatory,
                  alwaysPrint: signatory.alwaysPrint === "true",
                });
                location.reload();
              } catch (error) {
                setNotice(
                  error instanceof Error ? error.message : "Unable to save",
                );
              } finally {
                setSignatureBusy(false);
              }
            }}
          >
            <SearchSelect
              label="Staff member"
              value={signatory.userId ?? ""}
              options={[
                { id: "", name: "Independent signatory" },
                ...staff.map((person) => ({
                  id: person.id,
                  name: person.name || person.email,
                  phone: person.phone,
                  email: person.email,
                  detail: person.labRole ?? "",
                })),
              ]}
              onChange={(id) => {
                const person = staff.find((row) => row.id === id);
                setSignatory({
                  ...signatory,
                  userId: id,
                  ...(person ? { name: person.name } : {}),
                });
              }}
              onAdd={() => setInlineStaff(true)}
            />
            <label>
              Signatory name
              <input
                required
                maxLength={160}
                value={signatory.name}
                onChange={(event) =>
                  setSignatory({ ...signatory, name: event.target.value })
                }
              />
            </label>
            <label>
              Qualification
              <input
                maxLength={300}
                value={signatory.qualification}
                onChange={(event) =>
                  setSignatory({
                    ...signatory,
                    qualification: event.target.value,
                  })
                }
              />
            </label>
            <label>Designation<input maxLength={160} value={signatory.designation ?? ""} onChange={e=>setSignatory({...signatory,designation:e.target.value})}/></label>
            <label>Professional registration number<input maxLength={120} value={signatory.registration ?? ""} onChange={e=>setSignatory({...signatory,registration:e.target.value})}/></label>
            <SearchSelect
              label="Print rule"
              options={[
                { id: "true", name: "Always print" },
                { id: "false", name: "Print when approving" },
              ]}
              value={signatory.alwaysPrint}
              onChange={(alwaysPrint) =>
                setSignatory({ ...signatory, alwaysPrint })
              }
            />
            {signatory.image && (
              <img
                src={imageUrl(signatory.image)}
                alt="Signature preview"
                style={{
                  maxWidth: "100%",
                  maxHeight: 100,
                  objectFit: "contain",
                }}
              />
            )}
            <label>
              Signature image (optional)
              <input
                type="file"
                accept="image/png,image/jpeg"
                onChange={(event) => {
                  void signatureUpload(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />
            </label>
            <Notice message={notice} error />
            <div className="form-actions">
              <button type="button" onClick={() => setSignatory(null)}>
                Cancel
              </button>
              <button className="primary" disabled={signatureBusy}>
                {signatureBusy ? "Saving…" : "Save"}
              </button>
            </div>
          </form>
        </Modal>
      )}
      {inlineStaff && (
        <RecordModal
          title="Add new staff member"
          fields={staffFields}
          initial={{ labRole: "pathologist" }}
          onClose={() => setInlineStaff(false)}
          onSave={async (draft) => {
            const created = await callSettings("invite-staff", draft);
            setStaff((rows) => [...rows, created as SafeStaff]);
            setSignatory((previous) =>
              previous
                ? { ...previous, userId: created.id, name: created.name }
                : previous,
            );
            if (created.inviteDelivery === "pending")
              setNotice("Staff added. Invitation email delivery is pending.");
          }}
        />
      )}
    </AppShell>
  );
}
