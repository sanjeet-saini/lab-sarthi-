"use client";
import { calculateReportRows } from "@/lib/report-calculations";
import { makeSummary, overall, languages, summaryTitle, summaryFooter, blockText, type Pair, type Template } from "@/lib/patient-summary";
import type { PrintSettings } from "@/server/db/schema";
import { useState } from "react";
import { ArrowRight, Check, ShieldCheck, FlaskConical } from "lucide-react";
import { AppShell } from "./app-shell";
import { altRecheck, acceptsResult, implausible, type ResultRule } from "@/lib/result-validation";
import { SearchSelect, Notice } from "./ui";
import { RecordModal } from "./record-form";
import { pickRange } from "@/server/results/ranges";
import { reportedFlag } from "@/server/results/flags";
import type { ParameterRange } from "@/server/db/schema";
export type EntryData = {
  print?:PrintSettings;
  tests?:{id:string;code:string}[];
  reportPrepared?: boolean;
  needsSecondApprover?:boolean;
  case: { id: string; stage: string };
  invoice: { id: string; number: string };
  patient: {
    name: string;
    ageDays: number;
    gender: string;
    phone: string | null;
  };
  items: { id: string; testId: string; name: string; cancelled: boolean }[];
  parameters: (ResultRule & {
    id: string;
    testId: string;
    name: string;
    unit: string;
    kind: string;
    decimals: number;
    summaryTemplate?:Template|null;
    interpretation: string | null;
  })[];
  ranges: ParameterRange[];
  results: {
    itemId: string;
    parameterId: string;
    value: string;
    flag: string;
    reference: string;
    unit?: string;
    parameterName?: string;
    overrideReason?: string | null;
  }[];
  samples: {
    id: string;
    sampleType: string;
    accession: string | null;
    status: string;
  }[];
};
export function ResultEntry({
  data,
  review = false,
  user,
  lab,
}: {
  data: EntryData;
  review?: boolean;
  user: { name: string; labRole: string };
  lab: { name: string };
}) {
  const initial = Object.fromEntries(
    data.results.map((r) => [`${r.itemId}:${r.parameterId}`, r.value]),
  );
  const [values, setValues] = useState<Record<string, string>>(initial);
  const [overrides, setOverrides] = useState<Record<string,{confirmed?:boolean;reason?:string}>>({});
  const [pendingText,setPendingText] = useState("");
  const [summaryEdits,setSummaryEdits]=useState<Record<string,Partial<Pair>>>({});
  const summary=review && data.print?.includeSummary!==false ? makeSummary(data.items.filter(i=>!i.cancelled).map(i=>({
    name:i.name,itemId:i.id,code:data.tests?.find(t=>t.id===i.testId)?.code??"",
    parameters:data.results.filter(r=>r.itemId===i.id).map(r=>{const p=data.parameters.find(p=>p.id===r.parameterId);return {...r,name:r.parameterName??p?.name??"",kind:p?.kind,summaryTemplate:p?.summaryTemplate};})
  })),data.print?.summaryLanguage) : null;
  const [saved, setSaved] = useState(initial);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [noteAction, setNoteAction] = useState<"reject" | "revision" | null>(
    null,
  );
  const locked =
    (!review && !!data.reportPrepared) ||
    ["report_ready", "delivered", "cancelled"].includes(data.case.stage);
  async function mutate(action: string, extra: Record<string, unknown> = {}) {
    setBusy(true);
    setNotice("");
    try {
      const response = await fetch("/api/results", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, caseId: data.case.id, ...extra }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      return result;
    } finally {
      setBusy(false);
    }
  }
  async function save(submit: boolean) {
    try {
      const rows = data.items
        .filter((i) => !i.cancelled)
        .flatMap((item) =>
          data.parameters
            .filter((p) => p.testId === item.testId)
            .map((p) => ({
              ...overrides[`${item.id}:${p.id}`],
              itemId: item.id,
              parameterId: p.id,
              value: values[`${item.id}:${p.id}`] ?? "",
            })),
        )
        .filter((r) => submit || r.value.trim());
      await mutate("save", { values: rows, submit });
      setSaved(values);
      if (submit) {
        setNotice("Results submitted for pathologist review.");
        location.assign("/reports/review");
      } else setNotice("Draft saved.");
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Unable to save");
    }
  }
  async function approve() {
    try {
      const pendingTests = pendingText.split(/\r?\n/).map(name=>name.trim()).filter(Boolean);
      if (pendingTests.length>50 || pendingTests.some(name=>name.length>160))
        throw new Error("Enter up to 50 test names of up to 160 characters each");
      await mutate("approve",{summaryEdits,pendingTests});
      location.assign("/reports");
    } catch (e) {
      setNotice(
        e instanceof Error ? e.message : "Approval could not be completed",
      );
    }
  }
  return (
    <AppShell
      name={user.name}
      role={user.labRole}
      labName={lab.name}
      title={review ? "Pathologist review" : "Result entry"}
      subtitle={
        review
          ? "A careful final check, before the report goes out."
          : "Enter findings, check the ranges, and move care forward."
      }
      section={review ? "/reports/review" : "/reports/entry"}
    >
      <Notice message={notice} />
      <section className="patient-strip">
        <div className="patient-avatar">{data.patient.name.slice(0, 1)}</div>
        <div>
          <h2>{data.patient.name}</h2>
          <p>
            {data.patient.ageDays < 365
              ? `${data.patient.ageDays} days`
              : `${Math.floor(data.patient.ageDays / 365)} years`}{" "}
            · {data.patient.gender} ·{" "}
            {data.patient.phone ?? "No mobile recorded"}
          </p>
        </div>
        <div className="patient-strip-meta">
          <strong>{data.invoice.number}</strong>
          <span className="badge">{data.case.stage.replaceAll("_", " ")}</span>
        </div>
      </section>
      <div className="stack">
        {data.items
          .filter((i) => !i.cancelled)
          .map((item) => (
            <section className="panel" key={item.id}>
              <div className="section-heading">
                <div>
                  <h2>
                    <FlaskConical size={18} />
                    {item.name}
                  </h2>
                  <p>
                    Reference bands selected for this patient’s age and gender.
                  </p>
                </div>
                <span className="badge">
                  {
                    data.parameters.filter((p) => p.testId === item.testId)
                      .length
                  }{" "}
                  parameters
                </span>
              </div>
              <div className="table-wrap">
                <table className="result-table">
                  <thead>
                    <tr>
                      <th>Parameter</th>
                      <th>Result</th>
                      <th>Unit</th>
                      <th>Reference range</th>
                      <th>Flag</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.parameters
                      .filter((p) => p.testId === item.testId)
                      .map((p) => {
                        const key = `${item.id}:${p.id}`;
                        const value = values[key] ?? "";
                        const range = pickRange(
                          data.ranges.filter((r) => r.parameterId === p.id),
                          {
                            ageDays: data.patient.ageDays,
                            gender: data.patient.gender as "M" | "F" | "O",
                          },
                        );
                        const stored = data.results.find(
                          (r) => r.itemId === item.id && r.parameterId === p.id,
                        );
                        const warning = implausible(value,p);
                        const updateValue = (next: string) => {
                          if (!acceptsResult(next,p,true)) return;
                          setValues({...values,[key]:next});
                          setOverrides({...overrides,[key]:{}});
                        };
                        const override = overrides[key] ?? {};
                        let flag = review ? (stored?.flag ?? "") : "";
                        if (
                          !review &&
                          value &&
                          p.kind === "numeric" &&
                          range &&
                          acceptsResult(value,p)
                        )
                          flag = reportedFlag(value, range);
                        const reference = review
                          ? (stored?.reference ?? "No entered range")
                          : range
                            ? range.textNormal ||
                              [range.low, range.high]
                                .filter((x) => x !== null)
                                .join(" – ")
                            : "No matching range";
                        return (
                          <tr key={p.id}>
                            <td>
                              <strong>
                                {review
                                  ? (stored?.parameterName ?? p.name)
                                  : p.name}
                              </strong>
                              {p.interpretation && (
                                <small>{p.interpretation}</small>
                              )}
                            </td>
                            <td data-label="Result">
                              {review || locked ? (
                                <strong className={`flag-value flag-${flag}`}>
                                  {value || "—"}
                                </strong>
                              ) : p.kind === "options" ? (
                                <SearchSelect label={p.name} value={value} onChange={updateValue} options={p.options.map(name=>({id:name,name}))}/>
                              ) : (
                                <>
                                  <input aria-label={p.name} inputMode={p.kind === "numeric" ? "decimal" : "text"} value={value} onChange={e=>updateValue(e.target.value)} list={p.options.length ? key : undefined} />
                                  {p.options.length > 0 && <datalist id={key}>{p.options.map(option=><option key={option} value={option}/>)}</datalist>}
                                </>
                              )}
                              {!review && !locked && altRecheck(data.tests?.find(t=>t.id===item.testId)?.code??"",p.name,p.unit,value,p) && <p role="alert" className="result-warning">Please re-check the ALT digits and unit. This value is near the configured upper limit.</p>}
                              {review || locked ? stored?.overrideReason && <div className="result-warning"><strong>Re-checked outside possible limits</strong><p>{stored.overrideReason}</p></div> : warning && (
                                <div className="result-warning">
                                  <strong role="alert">Value not possible in the human body — please check for a typo (allowed {p.possibleMin ?? "no minimum"}–{p.possibleMax ?? "no maximum"} {p.unit})</strong>
                                  <label><input type="checkbox" checked={!!override.confirmed} onChange={e=>setOverrides({...overrides,[key]:{...override,confirmed:e.target.checked}})}/> I have re-checked, save anyway</label>
                                  {override.confirmed && <label>Reason for override<input maxLength={500} value={override.reason ?? ""} onChange={e=>setOverrides({...overrides,[key]:{...override,reason:e.target.value}})}/></label>}
                                </div>
                              )}
                            </td>
                            <td data-label="Unit">
                              {(review ? (stored?.unit ?? p.unit) : p.unit) ||
                                "—"}
                            </td>
                            <td data-label="Reference">{reference}</td>
                            <td data-label="Flag">
                              <span
                                className={`badge ${flag === "CH" || flag === "CL" ? "danger" : flag === "H" || flag === "L" ? "warn" : ""}`}
                              >
                                {flag || "—"}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    {calculateReportRows(data.tests?.find(t=>t.id===item.testId)?.code ?? "",
                      data.parameters.filter(p=>p.testId===item.testId).map(p=>({
                        name:p.name, unit:p.unit, value:values[`${item.id}:${p.id}`] ?? "",
                      }))).map(row=><tr key={row.name}>
                        <td>{row.name}<small>Calculated</small></td><td data-label="Result">{row.value}</td>
                        <td data-label="Unit">{row.unit}</td><td/><td/>
                      </tr>)}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
      </div>
      {review && !locked && <section className="panel"><label>Results to follow
        <textarea rows={2} maxLength={8050} value={pendingText} onChange={e=>setPendingText(e.target.value)} placeholder="Pending send-out tests for this visit, one per line"/>
      </label></section>}
      {summary && <section className="panel">{languages(summary).map(lang=><div key={lang} lang={lang}>
        <h2>{summaryTitle[lang]}</h2><p>{overall(summary,lang)}</p>
        {summary.blocks.map(b=><label key={b.id}>{b.name} ({lang})<textarea rows={3} maxLength={8000} disabled={locked || !!data.reportPrepared} value={summaryEdits[b.id]?.[lang]??b.text[lang]} onChange={e=>setSummaryEdits({...summaryEdits,[b.id]:{...summaryEdits[b.id],[lang]:e.target.value}})}/>{b.critical && <strong>{blockText({...b,text:{en:"",hi:""}},lang)}</strong>}</label>)}
        <small>{summaryFooter[lang]}</small></div>)}</section>}
      <div className="entry-actions panel">
        {locked ? (
          <span className="muted">
            <ShieldCheck size={17} /> Approved clinical results are locked.
          </span>
        ) : review ? (
          <>
            <div className="muted">
              {data.needsSecondApprover?"A second user must approve results you entered.":"Approval locks this report and generates the patient PDF."}
            </div>
            <div className="form-actions">
              <button disabled={busy} onClick={() => setNoteAction("reject")}>
                Reject with note
              </button>
              <button disabled={busy} onClick={() => setNoteAction("revision")}>
                Request revision
              </button>
              <button className="primary" disabled={busy || data.needsSecondApprover} onClick={approve}>
                {busy ? "Generating report…" : "Approve & generate report"}
                <Check size={17} />
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="muted">
              Check critical values before submitting.
            </div>
            <div className="form-actions">
              <button
                disabled={busy}
                onClick={() => {
                  setValues(saved);
                  setOverrides({});
                  setNotice("");
                }}
              >
                Cancel
              </button>
              <button disabled={busy} onClick={() => save(false)}>
                Save draft
              </button>
              <button
                className="primary"
                disabled={busy}
                onClick={() => save(true)}
              >
                {busy ? "Saving…" : "Submit for review"}
                <ArrowRight size={16} />
              </button>
            </div>
          </>
        )}
      </div>
      {noteAction && (
        <RecordModal
          title={
            noteAction === "reject"
              ? "Reject with a note"
              : "Request a revision"
          }
          fields={[
            {
              key: "note",
              label: "Clinical review note",
              kind: "textarea",
              required: true,
            },
          ]}
          onClose={() => setNoteAction(null)}
          onSave={async (d) => {
            await mutate(noteAction, { note: d.note });
            location.assign("/reports/review");
          }}
        />
      )}
    </AppShell>
  );
}
