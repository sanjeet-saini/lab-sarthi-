"use client";
import {ageFields} from "@/lib/patient-age";
import { AppLink } from "@/components/app-link";
import { useRef, useState } from "react";
import {
  UserRound,
  FlaskConical,
  CreditCard,
  ArrowUpRight,
  Check,
} from "lucide-react";
import { AppShell } from "./app-shell";
import { SearchSelect, Notice, Actions } from "./ui";
import { RecordModal, type FormField } from "./record-form";
import { formatINR, parsePaise } from "@/lib/money";
import { phoneDraft, normalizeIndianMobile } from "@/lib/phone";
export type PatientOption = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  ageDays: number;
  gender: string;
  salutation: string;
};
export type DoctorOption = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  clinic: string | null;
};
export type TestOption = {
  id: string;
  name: string;
  code: string;
  pricePaise: string;
  sampleType: string;
};
export type RegistrationData = {
  patients: PatientOption[];
  doctors: DoctorOption[];
  tests: TestOption[];
};
const empty = {
  patientId: "",
  name: "",
  phone: "",
  gender: "M",
  salutation: "Mr",
  years: "",
  months: "",
  days: "",
  dob: "",
  address: "",
  doctorId: "",
  panelName: "", referringCentre: "",
  discount: "",
  discountType: "flat",
  mode: "cash",
  received: "",
  notes: "",
};
export function RegisterPatient({
  data,
  user,
  lab,
}: {
  data: RegistrationData;
  user: { name: string; labRole: string };
  lab: { name: string; id: string };
}) {
  const [draft, setDraft] = useState(empty);
  const [patients, setPatients] = useState(data.patients);
  const [doctors, setDoctors] = useState(data.doctors);
  const [tests, setTests] = useState(data.tests);
  const [selected, setSelected] = useState<string[]>([]);
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [invoice, setInvoice] = useState<{
    invoiceId: string;
    invoiceNumber: string;
  } | null>(null);
  const [modal, setModal] = useState<"patient" | "doctor" | "test" | null>(
    null,
  );
  const formRef = useRef<HTMLFormElement>(null);
  const set = (key: keyof typeof empty, value: string) =>
    setDraft((d) => ({ ...d, [key]: value }));
  const lookupSequence = useRef({ patient: 0, doctor: 0, test: 0 });
  function lookup(kind: "patient" | "doctor" | "test", search: string) {
    const sequence = ++lookupSequence.current[kind];
    setTimeout(async () => {
      if (sequence !== lookupSequence.current[kind]) return;
      try {
        const response = await fetch(
          `/api/records?kind=${kind}&q=${encodeURIComponent(search)}`,
        );
        if (!response.ok) return;
        const result = await response.json();
        if (sequence !== lookupSequence.current[kind]) return;
        const merge = <T extends { id: string }>(current: T[], next: T[]) => [
          ...next,
          ...current.filter((p) => !next.some((n) => n.id === p.id)),
        ];
        if (kind === "patient") setPatients((p) => merge(p, result));
        if (kind === "doctor") setDoctors((p) => merge(p, result));
        if (kind === "test") setTests((p) => merge(p, result));
      } catch {
        /* Keep available options when the connection is interrupted. */
      }
    }, 180);
  }
  const subtotal = selected.reduce(
    (sum, id) => sum + BigInt(tests.find((t) => t.id === id)?.pricePaise ?? 0),
    0n,
  );
  let discount = 0n;
  try {
    discount =
      draft.discountType === "pct"
        ? (subtotal * BigInt(Math.round(Number(draft.discount || 0) * 100))) /
          10000n
        : parsePaise(draft.discount || "0");
  } catch {
    discount = 0n;
  }
  const total = subtotal - discount > 0n ? subtotal - discount : 0n;
  let received = 0n;
  try {
    received = parsePaise(draft.received || "0");
  } catch {}
  const due = total > received ? total - received : 0n;
  function choosePatient(id: string) {
    const p = patients.find((x) => x.id === id);
    if (!p) {
      setDraft({ ...empty, phone: draft.phone });
      return;
    }
    setDraft((d) => ({
      ...d,
      patientId: p.id,
      name: p.name,
      phone: p.phone ?? "",
      gender: p.gender,
      salutation: p.salutation,
      ...ageFields(p.ageDays),
      address: p.address ?? "",
    }));
  }
  async function findPhone(value: string) {
    const normalized = normalizeIndianMobile(value);
    if (!normalized) return;
    const existing = patients.find((p) => p.phone === normalized);
    if (existing) {
      choosePatient(existing.id);
      return;
    }
    try {
      const response = await fetch(
        `/api/records?kind=patient&q=${encodeURIComponent(normalized)}`,
      );
      if (!response.ok) return;
      const rows: PatientOption[] = await response.json();
      const p = rows.find((p) => p.phone === normalized);
      if (!p) return;
      setPatients((current) => [
        p,
        ...current.filter((row) => row.id !== p.id),
      ]);
      setDraft((d) =>
        d.phone !== value
          ? d
          : {
              ...d,
              patientId: p.id,
              name: p.name,
              phone: p.phone ?? "",
              gender: p.gender,
              salutation: p.salutation,
              ...ageFields(p.ageDays),
              address: p.address ?? "",
            },
      );
    } catch {
      /* Registration remains available if lookup is interrupted. */
    }
  }
  function reset() {
    setDraft(empty);
    setSelected([]);
    setMessage("");
    setKey(crypto.randomUUID());
  }
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (draft.phone && !normalizeIndianMobile(draft.phone)) {
      setMessage("Enter a valid Indian mobile number");
      return;
    }
    if (!selected.length) {
      setMessage("Select at least one test");
      return;
    }
    if (received > total) {
      setMessage("Received amount cannot exceed the total");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/billing", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "register",
          idempotencyKey: key,
          patient: {
            id: draft.patientId || undefined,
            salutation: draft.salutation,
            name: draft.name,
            gender: draft.gender,
            ...(draft.dob
              ? { dob: draft.dob }
              : {
                  age: {
                    y: Number(draft.years || 0),
                    m: Number(draft.months || 0),
                    d: Number(draft.days || 0),
                  },
                }),
            phone: draft.phone || undefined,
            address: draft.address,
          },
          panelName: draft.panelName, referringCentre: draft.referringCentre,
          doctorId: draft.doctorId || undefined,
          testIds: selected,
          discount: { type: draft.discountType, value: draft.discount || "0" },
          payment: {
            mode: draft.mode,
            received: draft.received || "0",
            notes: draft.notes,
          },
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setInvoice(result);
      reset();
      setMessage("Patient registered. The bill is ready.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Unable to register");
    } finally {
      setBusy(false);
    }
  }
  const inlineFields: FormField[] =
    modal === "doctor"
      ? [
          { key: "name", label: "Doctor name", required: true },
          { key: "phone", label: "Mobile", kind: "phone" },
          { key: "email", label: "Email", kind: "email" },
          { key: "clinic", label: "Clinic" },
          { key: "qualification", label: "Qualification" },
          { key: "registration", label: "Registration number" },
        ]
      : modal === "test"
        ? [
            { key: "name", label: "Test name", required: true },
            { key: "code", label: "Code", required: true },
            { key: "price", label: "Price (₹)", kind: "money", required: true },
            {
              key: "sampleType",
              label: "Sample type",
              kind: "select",
              required: true,
              options: [
                "Blood",
                "Urine",
                "Stool",
                "Semen",
                "Serum",
                "Plasma",
              ].map((id) => ({ id, name: id })),
            },
          ]
        : [
            { key: "name", label: "Patient name", required: true },
            { key: "phone", label: "Mobile", kind: "phone" },
            { key: "email", label: "Email", kind: "email" },
            {
              key: "gender",
              label: "Gender",
              kind: "select",
              required: true,
              options: [
                { id: "M", name: "Male" },
                { id: "F", name: "Female" },
                { id: "O", name: "Other" },
              ],
            },
            {
              key: "ageDays",
              label: "Age in days",
              kind: "number",
              required: true,
            },
            { key: "address", label: "Address", kind: "textarea" },
          ];
  async function inlineSave(values: Record<string, string>) {
    const response = await fetch("/api/records", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: modal, action: "create", ...values }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    if (modal === "patient") {
      setPatients((p) => [result, ...p]);
      setDraft((d) => ({
        ...d,
        patientId: result.id,
        name: result.name,
        phone: result.phone ?? "",
        gender: result.gender,
        salutation: result.salutation,
        ...ageFields(result.ageDays),
        address: result.address ?? "",
      }));
    }
    if (modal === "doctor") {
      setDoctors((d) => [result, ...d]);
      set("doctorId", result.id);
    }
    if (modal === "test") {
      setTests((t) => [result, ...t]);
      setSelected((s) => [...s, result.id]);
    }
  }
  return (
    <AppShell
      name={user.name}
      role={user.labRole}
      labName={lab.name}
      title="Register patient"
      subtitle="A few details. A clear start to care."
      section="/patients/register"
    >
      <Notice message={message} error={!invoice} />
      {invoice && (
        <div className="notice success-bill">
          <Check size={18} />
          <span>Bill {invoice.invoiceNumber} is ready.</span>
          <AppLink
            href={`/api/print/receipt/${invoice.invoiceId}?paper=a4`}
          >
            Print A4 <ArrowUpRight size={14} />
          </AppLink>
          <AppLink
            href={`/api/print/receipt/${invoice.invoiceId}?paper=80mm`}
          >
            80 mm receipt <ArrowUpRight size={14} />
          </AppLink>
        </div>
      )}
      <form
        ref={formRef}
        onSubmit={save}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            formRef.current?.requestSubmit();
          }
        }}
      >
        <div className="registration-grid">
          <div className="stack">
            <section className="panel">
              <div className="section-heading">
                <div>
                  <h2>
                    <UserRound size={19} /> Patient details
                  </h2>
                  <p>
                    Start with the mobile number to find a returning patient.
                  </p>
                </div>
                <span className="step-number">01</span>
              </div>
              <div className="form-grid">
                <label>
                  Mobile number
                  <input
                    type="tel"
                    autoFocus
                    autoComplete="tel-national"
                    placeholder="10-digit Indian mobile"
                    value={draft.phone}
                    onChange={(e) => {
                      set("phone", phoneDraft(e.target.value));
                      e.target.setCustomValidity("");
                    }}
                    onBlur={(e) => {
                      e.target.setCustomValidity(
                        !draft.phone || normalizeIndianMobile(draft.phone)
                          ? ""
                          : "Enter a valid Indian mobile number",
                      );
                      findPhone(draft.phone);
                    }}
                  />
                </label>
                <SearchSelect
                  label="Patient"
                  onSearch={(q) => lookup("patient", q)}
                  placeholder="Find a returning patient"
                  options={patients.map((p) => ({
                    id: p.id,
                    name: p.name,
                    phone: p.phone,
                    email: p.email,
                    detail: p.address ?? "",
                  }))}
                  value={draft.patientId}
                  onChange={choosePatient}
                  onAdd={() => setModal("patient")}
                />
                <div className="full-span">
                  <span className="field-label">Salutation</span>
                  <div className="salutations">
                    {["Mr", "Mrs", "Ms", "Baby"].map((s) => (
                      <button
                        type="button"
                        key={s}
                        aria-pressed={draft.salutation === s}
                        onClick={() =>
                          setDraft((d) => ({
                            ...d,
                            salutation: s,
                            gender:
                              s === "Mr"
                                ? "M"
                                : s === "Mrs" || s === "Ms"
                                  ? "F"
                                  : d.gender,
                          }))
                        }
                      >
                        {s}
                      </button>
                    ))}
                    <SearchSelect
                      label="More"
                      placeholder="More"
                      options={[
                        { id: "Dr", name: "Dr" },
                        { id: "Master", name: "Master" },
                        { id: "Mx", name: "Mx" },
                      ]}
                      value={draft.salutation}
                      onChange={(v) => set("salutation", v)}
                    />
                  </div>
                </div>
                <label>
                  Full name
                  <input
                    required
                    maxLength={160}
                    autoComplete="name"
                    value={draft.name}
                    onChange={(e) => set("name", e.target.value)}
                    placeholder="Patient’s full name"
                  />
                </label>
                <SearchSelect
                  label="Gender"
                  value={draft.gender}
                  onChange={(v) => set("gender", v)}
                  options={[
                    { id: "M", name: "Male" },
                    { id: "F", name: "Female" },
                    { id: "O", name: "Other" },
                  ]}
                />
                <div>
                  <span className="field-label">Age</span>
                  <div className="age-fields">
                    {(["years", "months", "days"] as const).map((k) => (
                      <label key={k}>
                        <input
                          type="number"
                          min={0}
                          max={k === "years" ? 150 : k === "months" ? 11 : Number(draft.months)===11?34:31}
                          aria-label={`Age ${k}`}
                          value={draft[k]}
                          onChange={(e) => {
                            if (!/^\d*$/.test(e.target.value)) return;
                            set(k, e.target.value);
                            set("dob", "");
                          }}
                          placeholder="0"
                        />
                        {k}
                      </label>
                    ))}
                  </div>
                </div>
                <label>
                  Date of birth (optional)
                  <input
                    type="date"
                    max={new Date().toLocaleDateString("en-CA", {
                      timeZone: "Asia/Kolkata",
                    })}
                    value={draft.dob}
                    onChange={(e) => set("dob", e.target.value)}
                  />
                </label>
                <label className="full-span">
                  Address
                  <input
                    maxLength={1000}
                    value={draft.address}
                    onChange={(e) => set("address", e.target.value)}
                    placeholder="Locality, city"
                  />
                </label>
                <div className="full-span">
                  <label>Booked package / panel<input maxLength={160} value={draft.panelName} onChange={e=>set("panelName", e.target.value)}/></label>
                  <label>Referring centre<input maxLength={160} value={draft.referringCentre} onChange={e=>set("referringCentre", e.target.value)}/></label>
                  <SearchSelect
                    label="Referring doctor"
                    onSearch={(q) => lookup("doctor", q)}
                    value={draft.doctorId}
                    onChange={(v) => set("doctorId", v)}
                    options={[
                      { id: "", name: "Self / no referral" },
                      ...doctors.map((d) => ({
                        id: d.id,
                        name: d.name,
                        phone: d.phone,
                        email: d.email,
                        detail: d.clinic ?? "",
                      })),
                    ]}
                    onAdd={() => setModal("doctor")}
                    placeholder="Self / no referral"
                  />
                </div>
              </div>
            </section>
            <section className="panel">
              <div className="section-heading">
                <div>
                  <h2>
                    <FlaskConical size={19} /> Tests to order
                  </h2>
                  <p>
                Search by name or test code. One patient case is one report charge.
                  </p>
                </div>
                <span className="step-number">02</span>
              </div>
              <SearchSelect
                label="Test"
                onSearch={(q) => lookup("test", q)}
                value={selected}
                multiple
                onChange={(id) =>
                  setSelected((s) =>
                    s.includes(id) ? s.filter((x) => x !== id) : [...s, id],
                  )
                }
                options={tests.map((t) => ({
                  id: t.id,
                  name: t.name,
                  detail: `${t.code} · ${t.sampleType} · ${formatINR(BigInt(t.pricePaise))}`,
                }))}
                onAdd={() => setModal("test")}
                placeholder="Search the test catalogue…"
              />
              {selected.length ? (
                <div className="selected-tests">
                  {selected.map((id) => {
                    const t = tests.find((x) => x.id === id)!;
                    return (
                      <div key={id}>
                        <span className="test-icon">
                          <FlaskConical size={17} />
                        </span>
                        <span>
                          <strong>{t.name}</strong>
                          <small>
                            {t.code} · {t.sampleType}
                          </small>
                        </span>
                        <b>{formatINR(BigInt(t.pricePaise))}</b>
                        <Actions
                          items={[
                            {
                              label: "Remove test",
                              onClick: () =>
                                setSelected((s) => s.filter((x) => x !== id)),
                            },
                          ]}
                        />
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="empty-state compact">
                  <FlaskConical size={26} />
                  <p>Add tests to build this patient’s bill.</p>
                </div>
              )}
            </section>
          </div>
          <aside className="billing-summary panel">
            <div className="section-heading">
              <h2>
                <CreditCard size={19} /> Bill summary
              </h2>
              <span className="step-number">03</span>
            </div>
            <div className="bill-line">
              <span>Subtotal · {selected.length} tests</span>
              <strong>{formatINR(subtotal)}</strong>
            </div>
            <div className="discount-grid">
              <label>
                Discount
                <input
                  inputMode="decimal"
                  pattern="[0-9]+(\.[0-9]{1,2})?"
                  placeholder="0.00"
                  value={draft.discount}
                  onChange={e => { if (/^\d*(?:\.\d{0,2})?$/.test(e.target.value)) set("discount", e.target.value); }}
                />
              </label>
              <SearchSelect
                label="Type"
                value={draft.discountType}
                onChange={(v) => set("discountType", v)}
                options={[
                  { id: "flat", name: "Flat (₹)" },
                  { id: "pct", name: "Percent (%)" },
                ]}
              />
            </div>
            <div className="bill-total">
              <span>Total amount</span>
              <strong>{formatINR(total)}</strong>
            </div>
            <SearchSelect
              label="Payment mode"
              value={draft.mode}
              onChange={(v) => set("mode", v)}
              options={[
                { id: "cash", name: "Cash" },
                { id: "upi", name: "UPI" },
                { id: "card", name: "Card" },
              ]}
            />
            <label>
              Amount received (₹)
              <input
                required
                inputMode="decimal"
                pattern="[0-9]+(\.[0-9]{1,2})?"
                placeholder="0.00"
                value={draft.received}
                onChange={e => { if (/^\d*(?:\.\d{0,2})?$/.test(e.target.value)) set("received", e.target.value); }}
              />
            </label>
            <button
              type="button"
              className="text-button"
              onClick={() =>
                set(
                  "received",
                  `${total / 100n}.${(total % 100n).toString().padStart(2, "0")}`,
                )
              }
            >
              Mark fully paid
            </button>
            <div className="bill-line due">
              <span>Balance due</span>
              <strong>{formatINR(due)}</strong>
            </div>
            <label>
              Payment notes
              <input
                maxLength={500}
                value={draft.notes}
                onChange={(e) => set("notes", e.target.value)}
                placeholder="Optional reference or note"
              />
            </label>
            <button
              className="primary gradient"
              disabled={busy}
              aria-keyshortcuts="Control+Enter"
            >
              {busy ? "Saving…" : "Save & Generate Bill"}
              <ArrowUpRight size={17} />
            </button>
            <button type="button" onClick={reset}>
              Cancel
            </button>
            <p className="field-help">
              Ctrl + Enter to save. Wallet charges apply when the bill is saved.
            </p>
          </aside>
        </div>
      </form>
      {modal && (
        <RecordModal
          title={`Add new ${modal}`}
          fields={inlineFields}
          initial={
            modal === "patient"
              ? { phone: draft.phone, gender: draft.gender, ageDays: "0" }
              : modal === "test"
                ? { sampleType: "Blood", price: "0" }
                : {}
          }
          onClose={() => setModal(null)}
          onSave={inlineSave}
        />
      )}
    </AppShell>
  );
}
