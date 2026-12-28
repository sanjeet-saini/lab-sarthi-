"use client";
import { useState } from "react";
import { AppShell } from "./app-shell";
import { SearchSelect, Notice } from "./ui";
import { validateSlabs, type PricingSlab } from "@/lib/pricing";
import { parsePaise } from "@/lib/money";

type DraftSlab = { name: string; from: string; to: string; rate: string };
function toDraft(slabs: PricingSlab[]): DraftSlab[] {
  return slabs.map((s) => ({
    name: s.name ?? "Custom",
    from: String(s.from),
    to: s.to === null ? "" : String(s.to),
    rate: (s.ratePaise / 100).toFixed(2),
  }));
}
export function AdminPricing({
  name,
  defaults,
  overrides,
  labs,
  trialCredit,
  role = "super_admin",
  mayEdit = true,
  initialLab = "",
}: {
  name: string;
  defaults: PricingSlab[];
  overrides: (PricingSlab & { labId: string | null })[];
  labs: { id: string; name: string }[];
  trialCredit: string;
  initialLab?: string;
  role?: string;
  mayEdit?: boolean;
}) {
  const [labId, setLabId] = useState(initialLab);
  const [draft, setDraft] = useState(toDraft(savedSlabs(initialLab)));
  const [trial, setTrial] = useState(trialCredit);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  function savedSlabs(id: string) {
    const rows = overrides.filter((s) => s.labId === id);
    return rows.length
      ? rows
      : id
        ? defaults.map((s) => ({ ...s, name: "Custom" }))
        : defaults;
  }
  function selectScope(id: string) {
    setLabId(id);
    setDraft(toDraft(savedSlabs(id)));
    setTrial(trialCredit);
    setNotice("");
  }
  async function save(reset = false) {
    setBusy(true);
    setNotice("");
    try {
      const slabs = reset
        ? null
        : validateSlabs(
            draft.map((s) => ({
              name: s.name,
              from: Number(s.from),
              to: s.to.trim() ? Number(s.to) : null,
              ratePaise: Number(parsePaise(s.rate)),
            })),
          );
      const response = await fetch("/api/admin", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "save-pricing",
          labId: labId || null,
          slabs,
          ...(!labId ? { trialCredit: trial } : {}),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      location.reload();
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : "Unable to save pricing",
      );
    } finally {
      setBusy(false);
    }
  }
  function change(index: number, field: keyof DraftSlab, value: string) {
    setDraft(
      draft.map((row, i) => (i === index ? { ...row, [field]: value } : row)),
    );
  }
  return (
    <AppShell
      admin
      name={name}
      role={role}
      section="/admin/pricing"
      title="Report pricing"
      subtitle="Marginal monthly slabs. Every feature is included for every lab."
    >
      <Notice message={notice} />
      <section className="panel">
        <SearchSelect
          label="Pricing scope"
          value={labId}
          onChange={selectScope}
          options={[{ id: "", name: "Platform defaults" }, ...labs]}
        />
        <p>
          {labId
            ? overrides.some((s) => s.labId === labId)
              ? "This lab has its own override."
              : "This lab currently uses the platform defaults. Saving creates an override."
            : "Changes apply to future charges for labs using platform defaults."}
        </p>
        <p>
          Use consecutive report numbers starting at 1. Leave the final upper
          limit empty. Rates are rupees per report.
        </p>
        <fieldset disabled={!mayEdit} className="stack">
          {draft.map((slab, index) => (
            <fieldset key={index} className="pricing-editor-row">
              <legend>Slab {index + 1}</legend>
              <label>
                Plan name
                <input
                  maxLength={80}
                  readOnly={!labId}
                  value={slab.name}
                  onChange={(e) => change(index, "name", e.target.value)}
                />
              </label>
              <label>
                First report
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={slab.from}
                  onChange={(e) => change(index, "from", e.target.value)}
                />
              </label>
              <label>
                Last report (empty for onwards)
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={slab.to}
                  onChange={(e) => change(index, "to", e.target.value)}
                />
              </label>
              <label>
                Rate (₹)
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={slab.rate}
                  onChange={(e) => change(index, "rate", e.target.value)}
                />
              </label>
            </fieldset>
          ))}
        </fieldset>
        <div className="form-actions">
          <button
            disabled={!mayEdit || busy || !labId}
            onClick={() =>
              setDraft([
                ...draft,
                { name: "Custom", from: "", to: "", rate: "" },
              ])
            }
          >
            Add slab
          </button>
          <button
            disabled={!mayEdit || busy || !labId || draft.length < 2}
            onClick={() => setDraft(draft.slice(0, -1))}
          >
            Remove last slab
          </button>
        </div>
        {!labId && (
          <label>
            Starting trial credit (₹)
            <input
              type="number"
              min="0"
              step="0.01"
              value={trial}
              onChange={(e) => setTrial(e.target.value)}
            />
          </label>
        )}
        <div className="form-actions">
          <button
            className="primary"
            disabled={!mayEdit || busy}
            onClick={() => save()}
          >
            Save pricing
          </button>
          <button
            disabled={!mayEdit || busy}
            onClick={() => selectScope(labId)}
          >
            Cancel
          </button>
          {labId && (
            <button disabled={!mayEdit || busy} onClick={() => save(true)}>
              Restore platform defaults
            </button>
          )}
        </div>
      </section>
    </AppShell>
  );
}
