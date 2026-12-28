"use client";
import {
  DEFAULT_PRICING_SLABS,
  validateSlabs,
  type PricingSlab,
} from "@/lib/pricing";
import { parsePaise } from "@/lib/money";
import { useState } from "react";
import { Modal, Notice, SearchSelect, type Option } from "./ui";
import { normalizeIndianMobile } from "@/lib/phone";
export type FormField = {
  key: string;
  label: string;
  kind?:
    | "text"
    | "date"
    | "email"
    | "password"
    | "phone"
    | "number"
    | "money"
    | "textarea"
    | "slabs"
    | "select";
  when?: (draft: Record<string, string>) => boolean;
  readonly?: boolean;
  required?: boolean;
  options?: Option[];
  createRelated?: {
    title: string;
    fields: FormField[];
    save: (draft: Record<string, string>) => Promise<Option>;
  };
  help?: string;
  wide?: boolean;
  min?: number;
  max?: number;
  maxLength?: number;
};
type SlabDraft = { name: string; from: string; to: string; rate: string };
export function draftSlabs(slabs: PricingSlab[] = DEFAULT_PRICING_SLABS) {
  return JSON.stringify(
    slabs.map((s) => ({
      name: s.name ?? "Custom",
      from: String(s.from),
      to: s.to === null ? "" : String(s.to),
      rate: (s.ratePaise / 100).toFixed(2),
    })),
  );
}
export function parseDraftSlabs(value: string) {
  return validateSlabs(
    (JSON.parse(value) as SlabDraft[]).map((s) => ({
      name: s.name,
      from: Number(s.from),
      to: s.to === "" ? null : Number(s.to),
      ratePaise: Number(parsePaise(s.rate)),
    })),
  );
}
function SlabFields({
  value,
  change,
}: {
  value: string;
  change: (value: string) => void;
}) {
  const rows: SlabDraft[] = JSON.parse(value);
  return (
    <div className="stack">
      {rows.map((s, i) => (
        <fieldset key={i}>
          <legend>Slab {i + 1}</legend>
          {(["name", "from", "to", "rate"] as const).map((k) => (
            <label key={k}>
              {
                {
                  name: "Slab name",
                  from: "From report",
                  to: "To report (blank for onwards)",
                  rate: "Rate per report (₹)",
                }[k]
              }
              <input
                value={s[k]}
                inputMode={
                  k === "name" ? "text" : k === "rate" ? "decimal" : "numeric"
                }
                maxLength={80}
                onChange={(e) => {
                  const v = e.target.value;
                  if (
                    (k === "rate" && !/^\d*(?:\.\d{0,2})?$/.test(v)) ||
                    ((k === "from" || k === "to") && !/^\d*$/.test(v))
                  )
                    return;
                  change(
                    JSON.stringify(
                      rows.map((row, n) =>
                        n === i ? { ...row, [k]: v } : row,
                      ),
                    ),
                  );
                }}
              />
            </label>
          ))}
          {rows.length > 1 && (
            <button
              type="button"
              onClick={() =>
                change(JSON.stringify(rows.filter((_, n) => n !== i)))
              }
            >
              Remove slab
            </button>
          )}
        </fieldset>
      ))}
      <button
        type="button"
        onClick={() =>
          change(
            JSON.stringify([
              ...rows,
              { name: "Custom", from: "", to: "", rate: "" },
            ]),
          )
        }
      >
        Add slab
      </button>
    </div>
  );
}
export function RecordModal({
  title,
  fields,
  preview,
  initial = {},
  onClose,
  onSave,
}: {
  title: string;
  fields: FormField[];
  preview?: (draft: Record<string, string>) => React.ReactNode;
  initial?: Record<string, string>;
  onClose: () => void;
  onSave: (draft: Record<string, string>) => Promise<void>;
}) {
  const [draft, setDraft] = useState(initial);
  const [creating, setCreating] = useState<FormField | null>(null);
  const [added, setAdded] = useState<Record<string, Option[]>>({});
  const visible = fields.filter((field) => !field.when || field.when(draft));
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    for (const field of visible) {
      if (field.required && !draft[field.key]?.trim()) {
        setMessage(`${field.label} is required`);
        return;
      }
      if (
        field.kind === "phone" &&
        draft[field.key] &&
        !normalizeIndianMobile(draft[field.key])
      ) {
        setMessage("Enter a valid Indian mobile number");
        return;
      }
    }
    setBusy(true);
    try {
      await onSave(draft);
      onClose();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Unable to save");
    } finally {
      setBusy(false);
    }
  }
  if (creating?.createRelated) {
    const field = creating,
      config = creating.createRelated;
    return (
      <RecordModal
        title={config.title}
        fields={config.fields}
        onClose={() => setCreating(null)}
        onSave={async (values) => {
          const option = await config.save(values);
          setAdded((prev) => ({
            ...prev,
            [field.key]: [...(prev[field.key] ?? []), option],
          }));
          setDraft((prev) => ({ ...prev, [field.key]: option.id }));
        }}
      />
    );
  }
  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="form-grid">
          {visible.map((field) => (
            <div className={field.wide ? "full-span" : ""} key={field.key}>
              {field.kind === "slabs" ? (
                <SlabFields
                  value={draft[field.key] ?? draftSlabs()}
                  change={(v) => setDraft({ ...draft, [field.key]: v })}
                />
              ) : field.kind === "select" ? (
                <SearchSelect
                  label={field.label}
                  value={draft[field.key] ?? ""}
                  onAdd={
                    field.createRelated ? () => setCreating(field) : undefined
                  }
                  options={[
                    ...(field.options ?? []),
                    ...(added[field.key] ?? []),
                  ].filter(
                    (o) =>
                      field.key !== "pricingPlan" ||
                      o.id !== "reseller" ||
                      draft.resellerId,
                  )}
                  onChange={(v) =>
                    setDraft({
                      ...draft,
                      [field.key]: v,
                      ...(field.key === "resellerId" &&
                      !v &&
                      draft.pricingPlan === "reseller"
                        ? { pricingPlan: "standard" }
                        : {}),
                    })
                  }
                />
              ) : (
                <label>
                  {field.label}
                  {field.kind === "textarea" ? (
                    <textarea
                      rows={3}
                      required={field.required}
                      maxLength={field.maxLength ?? 2000}
                      value={draft[field.key] ?? ""}
                      onChange={(e) =>
                        setDraft({ ...draft, [field.key]: e.target.value })
                      }
                    />
                  ) : (
                    <input
                      required={field.required}
                      type={
                        field.kind === "date"
                          ? "date"
                          : field.kind === "email"
                            ? "email"
                            : field.kind === "password"
                              ? "password"
                              : field.kind === "number"
                                ? "number"
                                : field.kind === "phone"
                                  ? "tel"
                                  : "text"
                      }
                      readOnly={field.readonly}
                      step={field.kind === "number" && ["letterheadHeight","footerHeight"].includes(field.key) ? "any" : undefined}
                      min={field.min ?? 0}
                      max={field.max}
                      maxLength={field.maxLength ?? (field.kind === "password" ? 256 : 200)}
                      inputMode={field.kind === "money" ? "decimal" : undefined}
                      pattern={
                        field.kind === "money"
                          ? "[0-9]+([.][0-9]{1,2})?"
                          : undefined
                      }
                      value={draft[field.key] ?? ""}
                      onChange={(e) => {
                        e.target.setCustomValidity("");
                        const value = e.target.value;
                        if (
                          field.kind === "money" &&
                          !/^\d*(?:\.\d{0,2})?$/.test(value)
                        )
                          return;
                        if (field.kind === "number" && !/^\d*$/.test(value))
                          return;
                        if (
                          field.kind === "phone" &&
                          !/^\+?[\d ()-]*$/.test(value)
                        )
                          return;
                        setDraft({ ...draft, [field.key]: value });
                      }}
                      onBlur={(e) => {
                        if (field.kind === "phone" && e.target.value)
                          e.target.setCustomValidity(
                            normalizeIndianMobile(e.target.value)
                              ? ""
                              : "Enter a valid Indian mobile number",
                          );
                      }}
                    />
                  )}
                </label>
              )}
              {field.readonly && (
                <button
                  type="button"
                  onClick={() =>
                    navigator.clipboard.writeText(draft[field.key] ?? "")
                  }
                >
                  Copy {field.label}
                </button>
              )}
              {field.help && <p className="field-help">{field.help}</p>}
            </div>
          ))}
        </div>
        {preview?.(draft)}
        <Notice message={message} error />
        <div className="form-actions">
          <button
            type="button"
            onClick={() => {
              setDraft(initial);
              onClose();
            }}
          >
            Cancel
          </button>
          <button className="primary" disabled={busy}>
            {busy ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
