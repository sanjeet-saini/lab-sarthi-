"use client";
import { flags, parameterTemplate, type Template } from "@/lib/patient-summary";
import { ResultTypeImport } from "./result-type-import";
import { useState } from "react";
import { Plus, Search, FlaskConical, ShieldCheck } from "lucide-react";
import { AppShell } from "./app-shell";
import { Actions, Modal, Notice, SearchSelect } from "./ui";
import { RecordModal, type FormField } from "./record-form";
import { formatINR } from "@/lib/money";
export type CatalogData = {
  tests: {
    id: string;
    name: string;
    code: string;
    sampleType: string;
    pricePaise: string;
    categoryId: string | null;
    container: string | null;
    method: string | null;
    notes?: string | null;
    referenceSource?: string | null;
    tatHours: number;
    active: boolean;
  }[];
  categories: { id: string; name: string }[];
  parameters: {
    id: string;
    testId: string;
    name: string;
    unit: string;
    method?: string | null;
    reportRange?: string | null;
    kind: string;
    decimals: number;
    summaryTemplate?:Template|null;
    possibleMin: string | null;
    possibleMax: string | null;
    options: string[];
    allowQualifiers: boolean;
    position: number;
  }[];
  ranges: {
    id?: string;
    parameterId: string;
    gender: string;
    ageMinDays: number;
    ageMaxDays: number;
    low: string | null;
    high: string | null;
    critLow: string | null;
    critHigh: string | null;
    textNormal: string | null;
  }[];
  rangesAcknowledged: boolean;
};
type Range = Omit<CatalogData["ranges"][number], "parameterId" | "id">;
const initialRange: Range = {
  gender: "any",
  ageMinDays: 0,
  ageMaxDays: 73000,
  low: null,
  high: null,
  critLow: null,
  critHigh: null,
  textNormal: null,
};
function ParameterEditor({
  code,
  testId,
  parameter,
  ranges,
  onClose,
  onSave,
}: {
  code:string;
  testId: string;
  parameter?: CatalogData["parameters"][number];
  ranges: Range[];
  onClose: () => void;
  onSave: (input: unknown) => Promise<void>;
}) {
  const [name, setName] = useState(parameter?.name ?? "");
  const [custom,setCustom]=useState<Template|null>(parameter?.summaryTemplate??null);
  const template=custom??parameterTemplate(code,name);
  const [unit, setUnit] = useState(parameter?.unit ?? "");
  const [method,setMethod] = useState(parameter?.method ?? "");
  const [reportRange,setReportRange] = useState(parameter?.reportRange ?? "");
  const [kind, setKind] = useState(parameter?.kind ?? "numeric");
  const [min,setMin]=useState(parameter?.possibleMin ?? "");
  const [max,setMax]=useState(parameter?.possibleMax ?? "");
  const [qualifiers,setQualifiers]=useState(parameter?.allowQualifiers ?? false);
  const [choices,setChoices]=useState(parameter?.options.join("\n") ?? "");
  const [decimals, setDecimals] = useState(parameter?.decimals ?? 2);
  const [bands, setBands] = useState<Range[]>(
    ranges.length ? ranges : [{ ...initialRange }],
  );
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const update = (index: number, key: keyof Range, value: string) =>
    setBands((list) =>
      list.map((r, i) =>
        i === index
          ? {
              ...r,
              [key]:
                key === "ageMinDays" || key === "ageMaxDays"
                  ? Number(value)
                  : value || null,
            }
          : r,
      ),
    );
  return (
    <Modal
      title={parameter ? "Edit parameter" : "Add parameter"}
      onClose={onClose}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await onSave({
              id: parameter?.id,
              testId,
              name,
              unit,
              method, reportRange,
              summaryTemplate:custom,
              kind, resultType:kind, possibleMin:min || null, possibleMax:max || null, allowQualifiers:qualifiers, options:choices.split("\n").map(v=>v.trim()).filter(Boolean),
              decimals,
              position: parameter?.position ?? 0,
              ranges: bands,
            });
            onClose();
          } catch (e) {
            setNotice(e instanceof Error ? e.message : "Unable to save");
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="form-grid">
          <label>
            Parameter name
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label>
            Unit
            <input value={unit} onChange={(e) => setUnit(e.target.value)} />
          </label>
          <label>Report method<input maxLength={200} value={method} onChange={e=>setMethod(e.target.value)}/></label>
          <label>Printed reference interval (optional)<textarea maxLength={1200} value={reportRange} onChange={e=>setReportRange(e.target.value)}/><small>Numeric flags use the matching age and gender band.</small></label>
          <SearchSelect
            label="Result type"
            value={kind}
            onChange={setKind}
            options={[
              { id: "numeric", name: "Numeric" },
              { id: "mixed", name: "Mixed text and numbers" },
              { id: "options", name: "Options only" },
              { id: "text", name: "Descriptive text" },
            ]}
          />
          {kind==="numeric" && <>
            <label>Possible minimum<input type="number" min="0" max={max || undefined} step="any" value={min} onChange={e=>setMin(e.target.value)}/></label>
            <label>Possible maximum<input type="number" min={min || "0"} step="any" value={max} onChange={e=>setMax(e.target.value)}/></label>
            <label><input type="checkbox" checked={qualifiers} onChange={e=>setQualifiers(e.target.checked)}/> Allow leading &lt; or &gt;</label>
          </>}
          {(kind==="options" || kind==="text") && <label>Standard answers (one per line)<textarea required={kind==="options"} value={choices} onChange={e=>setChoices(e.target.value)}/></label>}
          <label>
            Decimal places
            <input
              type="number"
              min={0}
              max={6}
              value={decimals}
              onChange={(e) => setDecimals(Number(e.target.value))}
            />
          </label>
        </div>
        <div className="section-heading">
          <h3>Reference bands · ages in days</h3>
          <button
            type="button"
            onClick={() => setBands((r) => [...r, { ...initialRange }])}
          >
            <Plus size={14} />
            Add band
          </button>
        </div>
        {bands.map((r, i) => (
          <div className="range-card" key={i}>
            <div className="form-grid">
              <SearchSelect
                label="Gender"
                value={r.gender}
                onChange={(v) => update(i, "gender", v)}
                options={[
                  { id: "any", name: "Any" },
                  { id: "M", name: "Male" },
                  { id: "F", name: "Female" },
                ]}
              />
              <div className="form-actions">
                <Actions
                  items={[
                    {
                      label: "Remove band",
                      onClick: () =>
                        setBands((list) =>
                          list.filter((_, index) => index !== i),
                        ),
                    },
                  ]}
                />
              </div>
              <label>
                Minimum age (days)
                <input
                  type="number"
                  min={0}
                  required
                  value={r.ageMinDays}
                  onChange={(e) => update(i, "ageMinDays", e.target.value)}
                />
              </label>
              <label>
                Maximum age (days)
                <input
                  type="number"
                  min={r.ageMinDays}
                  required
                  value={r.ageMaxDays}
                  onChange={(e) => update(i, "ageMaxDays", e.target.value)}
                />
              </label>
              {kind === "numeric" ? (
                (["low", "high", "critLow", "critHigh"] as const).map((key) => (
                  <label key={key}>
                    {
                      {
                        low: "Lower limit",
                        high: "Upper limit",
                        critLow: "Critical low",
                        critHigh: "Critical high",
                      }[key]
                    }
                    <input
                      inputMode="decimal"
                      value={r[key] ?? ""}
                      onChange={(e) => update(i, key, e.target.value)}
                    />
                  </label>
                ))
              ) : (
                <label className="full-span">
                  Expected description
                  <input
                    value={r.textNormal ?? ""}
                    onChange={(e) => update(i, "textNormal", e.target.value)}
                  />
                </label>
              )}
            </div>
          </div>
        ))}
        <details><summary>Patient explanation templates</summary>{flags.map(key=><div key={key}>{(["en","hi"] as const).map(lang=><label key={lang}>{({what:"What it checks",N:"Normal",L:"Low",H:"High",CL:"Critical low",CH:"Critical high"})[key]} ({lang})
          <textarea required maxLength={500} value={template[key][lang]} onChange={e=>setCustom({...template,[key]:{...template[key],[lang]:e.target.value}})}/></label>)}</div>)}</details>
        <Notice message={notice} error />
        <div className="form-actions">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button disabled={busy} className="primary">
            {busy ? "Saving…" : "Save parameter"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
export function CatalogWorkspace({
  data,
  user,
  lab,
}: {
  data: CatalogData;
  user: { name: string; labRole: string };
  lab: { name: string };
}) {
  const [importing,setImporting] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [notice, setNotice] = useState("");
  const [modal, setModal] = useState<{
    kind: "test" | "category";
    row?: CatalogData["tests"][number];
  } | null>(null);
  const [parameterTest, setParameterTest] = useState<string | null>(null);
  const [parameter, setParameter] = useState<
    CatalogData["parameters"][number] | "new" | null
  >(null);
  const [priceEdit, setPriceEdit] = useState<{
    id: string;
    value: string;
  } | null>(null);
  async function mutate(action: string, input: unknown) {
    const response = await fetch("/api/catalog", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action, input }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    return result;
  }
  const rows = data.tests.filter(
    (t) =>
      `${t.name} ${t.code} ${t.sampleType}`
        .toLowerCase()
        .includes(query.toLowerCase()) &&
      (category === "all" || t.categoryId === category),
  );
  const testFields: FormField[] = [
    { key: "name", label: "Test name", required: true },
    { key: "code", label: "Test code", required: true },
    {
      key: "categoryId",
      label: "Category",
      kind: "select",
      options: [{ id: "", name: "Uncategorized" }, ...data.categories],
    },
    {
      key: "sampleType",
      label: "Sample type",
      kind: "select",
      required: true,
      options: ["Blood", "Serum", "Plasma", "Urine", "Stool", "Semen"].map(
        (id) => ({ id, name: id }),
      ),
    },
    { key: "price", label: "Price (₹)", kind: "money", required: true },
    {
      key: "tatHours",
      label: "Turnaround (hours)",
      kind: "number",
      required: true,
    },
    { key: "container", label: "Container" },
    { key: "method", label: "Method" },
    { key: "referenceSource", label: "Source of biological reference intervals", maxLength:500 },
    { key: "notes", label: "Interpretation notes", kind:"textarea", wide:true, maxLength:8000, help:"For a table, enter consecutive rows of cells separated by | characters." },
  ];
  return (
    <AppShell
      name={user.name}
      role={user.labRole}
      labName={lab.name}
      section="/tests"
      title="Test catalogue"
      subtitle="Your tests, your rates. Reference ranges that fit your patients."
    >
      <Notice message={notice} error />
      {!data.rangesAcknowledged && (
        <div className="reference-notice">
          <ShieldCheck size={22} />
          <div>
            <strong>
              Reference ranges are defaults. Your pathologist must check them
              before use.
            </strong>
            <p>
              Review age bands, gender-specific ranges and your lab’s method
              before approving patient reports. Enter your own test prices;
              unpriced tests start at ₹0.
            </p>
          </div>
          <button
            onClick={() =>
              mutate("acknowledge", {})
                .then(() => location.reload())
                .catch((e) => setNotice(e.message))
            }
          >
            Acknowledge review
          </button>
        </div>
      )}
      <section className="panel">
        <div className="section-heading">
          <div>
            <h2>Tests and parameters</h2>
            <p>
              {data.tests.length} tests · defaults are independently editable
              for your lab
            </p>
          </div>
          <div className="form-actions">
            <button onClick={() => setModal({ kind: "category" })}>
              Add category
            </button>
            <button
              className="primary"
              onClick={() => setModal({ kind: "test" })}
            >
              <Plus size={16} />
              Create test
            </button>
          </div>
        </div>
        {importing && <ResultTypeImport onClose={()=>setImporting(false)} onSave={async rows=>{await mutate("import-result-types",{rows}); location.reload();}}/>}
        <div className="toolbar">
          <button onClick={()=>setImporting(true)}>Import result types</button>
          <div className="search-input">
            <Search size={16} />
            <input
              placeholder="Search tests or codes…"
              aria-label="Search tests"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <SearchSelect
            label="Category"
            value={category}
            onChange={setCategory}
            options={[
              { id: "all", name: "All categories" },
              ...data.categories,
            ]}
          />
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Test</th>
                <th>Specimen</th>
                <th>Price</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t.id}>
                  <td>
                    <strong>{t.name}</strong>
                    <small>
                      {t.code} ·{" "}
                      {data.categories.find((c) => c.id === t.categoryId)
                        ?.name ?? "Uncategorized"}
                      {!t.active ? " · Archived" : ""}
                    </small>
                  </td>
                  <td>
                    {t.sampleType}
                    <small>{t.tatHours} h turnaround</small>
                  </td>
                  <td>
                    {priceEdit?.id === t.id ? (
                      <div className="inline-price">
                        <label>
                          Price (₹)
                          <input
                            aria-label={`Price for ${t.code}`}
                            inputMode="decimal"
                            value={priceEdit.value}
                            onChange={e => { if (/^\d*(?:\.\d{0,2})?$/.test(e.target.value)) setPriceEdit({ id: t.id, value: e.target.value }); }}
                          />
                        </label>
                        <button
                          onClick={() =>
                            mutate("save-test", {
                              ...t,
                              price: priceEdit.value,
                            })
                              .then(() => location.reload())
                              .catch((e) => setNotice(e.message))
                          }
                        >
                          Save
                        </button>
                        <button onClick={() => setPriceEdit(null)}>
                          Cancel
                        </button>
                      </div>
                    ) : (
                      formatINR(BigInt(t.pricePaise))
                    )}
                  </td>
                  <td>
                    <Actions
                      items={[
                        {
                          label: "Edit price",
                          onClick: () =>
                            setPriceEdit({
                              id: t.id,
                              value: `${BigInt(t.pricePaise) / 100n}.${(BigInt(t.pricePaise) % 100n).toString().padStart(2, "0")}`,
                            }),
                        },
                        {
                          label: "Edit details",
                          onClick: () => setModal({ kind: "test", row: t }),
                        },
                        {
                          label: "Parameters & ranges",
                          onClick: () => setParameterTest(t.id),
                        },
                        {
                          label: t.active ? "Archive test" : "Restore test",
                          onClick: () =>
                            mutate("save-test", {
                              ...t,
                              active: !t.active,
                              price: `${BigInt(t.pricePaise) / 100n}.${(BigInt(t.pricePaise) % 100n).toString().padStart(2, "0")}`,
                            })
                              .then(() => location.reload())
                              .catch((e) => setNotice(e.message)),
                        },
                      ]}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!rows.length && (
          <div className="empty-state">
            <FlaskConical />
            <p>No tests match this search.</p>
          </div>
        )}
      </section>
      {modal && (
        <RecordModal
          title={
            modal.kind === "category"
              ? "Add category"
              : modal.row
                ? "Edit test"
                : "Create test"
          }
          fields={
            modal.kind === "category"
              ? [{ key: "name", label: "Category name", required: true }]
              : testFields
          }
          initial={
            modal.row
              ? {
                  ...Object.fromEntries(
                    Object.entries(modal.row).map(([k, v]) => [
                      k,
                      String(v ?? ""),
                    ]),
                  ),
                  price: `${BigInt(modal.row.pricePaise) / 100n}.${(BigInt(modal.row.pricePaise) % 100n).toString().padStart(2, "0")}`,
                }
              : { sampleType: "Blood", price: "0", tatHours: "24" }
          }
          onClose={() => setModal(null)}
          onSave={async (d) => {
            await mutate(
              modal.kind === "category" ? "save-category" : "save-test",
              { ...d, id: modal.row?.id },
            );
            location.reload();
          }}
        />
      )}
      {parameterTest && (
        <Modal
          title={`Parameters · ${data.tests.find((t) => t.id === parameterTest)?.name}`}
          onClose={() => setParameterTest(null)}
        >
          <div className="stack">
            {data.parameters
              .filter((p) => p.testId === parameterTest)
              .map((p) => (
                <div className="parameter-row" key={p.id}>
                  <div>
                    <strong>{p.name}</strong>
                    <small>
                      {p.unit} ·{" "}
                      {data.ranges.filter((r) => r.parameterId === p.id).length}{" "}
                      reference bands
                    </small>
                  </div>
                  <Actions
                    items={[
                      {
                        label: "Edit parameter",
                        onClick: () => setParameter(p),
                      },
                    ]}
                  />
                </div>
              ))}
            <button className="primary" onClick={() => setParameter("new")}>
              <Plus size={16} />
              Add parameter
            </button>
          </div>
        </Modal>
      )}
      {parameter && parameterTest && (
        <ParameterEditor
          code={data.tests.find(t=>t.id===parameterTest)?.code??""}
          testId={parameterTest}
          parameter={parameter === "new" ? undefined : parameter}
          ranges={
            parameter === "new"
              ? []
              : data.ranges.filter((r) => r.parameterId === parameter.id)
          }
          onClose={() => setParameter(null)}
          onSave={async (input) => {
            await mutate("save-parameter", input);
            location.reload();
          }}
        />
      )}
    </AppShell>
  );
}
