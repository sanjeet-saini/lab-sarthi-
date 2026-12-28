"use client";
import { useState } from "react";
import { SearchSelect } from "./ui";
import {
  importFields,
  importExamples,
  headings,
  csvLine,
  type ImportKind,
} from "@/lib/import-fields";
type Result = {
  valid: number;
  invalid: number;
  errors: Row[];
  preview: (Row & { values: Record<string, string> })[];
};
type Row = { row: number; name: string; error: string };
function download(name: string, lines: string[][]) {
  const url = URL.createObjectURL(
    new Blob(["\uFEFF" + lines.map(csvLine).join("\r\n")], {
      type: "text/csv;charset=utf-8",
    }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function ImportPanel() {
  const [kind, setKind] = useState<ImportKind>("patients"),
    [file, setFile] = useState<File | null>(null),
    [headers, setHeaders] = useState<string[]>([]),
    [mapping, map] = useState<Record<string, number>>({});
  const [result, show] = useState<Result | null>(null),
    [busy, setBusy] = useState(false),
    [done, setDone] = useState(false),
    [notice, setNotice] = useState(""),
    [serial, resetFile] = useState(0);
  function reset() {
    setFile(null);
    setHeaders([]);
    map({});
    show(null);
    setNotice("");
    setDone(false);
    resetFile((n) => n + 1);
  }
  async function run(action: "columns" | "preview" | "import") {
    if (!file) return;
    const form = new FormData();
    form.set("action", action);
    form.set("file", file);
    form.set("kind", kind);
    form.set("mapping", JSON.stringify(mapping));
    setBusy(true);
    setNotice("");
    try {
      const res = await fetch("/api/import", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw Error(data.error || "Upload failed");
      if (action === "columns") {
        const cols: string[] = data.headers;
        setHeaders(cols);
        map(
          Object.fromEntries(
            importFields[kind].map((k) => [
              k,
              cols.findIndex((c) =>
                [k, headings[k]].some(
                  (n) => n.toLowerCase() === c.toLowerCase(),
                ),
              ),
            ]),
          ),
        );
        setNotice(data.count + " rows found. Check the column mapping.");
      } else {
        show(data);
        setDone(action === "import");
        setNotice(
          action === "import"
            ? data.valid + " imported, " + data.invalid + " skipped."
            : "Preview ready.",
        );
      }
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Unable to read file.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel stack">
      <h2>Import records</h2>
      <fieldset
        disabled={busy}
        className="stack"
        style={{ minWidth: 0, border: 0, padding: 0 }}
      >
        <SearchSelect
          label="Record type"
          value={kind}
          onChange={(id) => {
            reset();
            setKind(id as ImportKind);
          }}
          options={Object.keys(importFields).map((id) => ({
            id,
            name: id[0].toUpperCase() + id.slice(1),
          }))}
        />
        <button
          onClick={() =>
            download(kind + "-sample.csv", [
              importFields[kind].map((k) => headings[k]),
              importExamples[kind],
            ])
          }
        >
          Download sample CSV
        </button>
        <label>
          Excel or CSV file
          <input
            key={serial}
            type="file"
            accept=".xlsx,.csv"
            onChange={(e) => {
              const f = e.target.files?.[0];
              reset();
              if (f && f.size <= 20 * 1024 * 1024) setFile(f);
              else if (f) setNotice("Choose a file of up to 20 MB.");
            }}
          />
        </label>
        <small>
          {file ? file.name + " · " : ""}Up to 20 MB and 50,000 rows. Excel
          imports the first worksheet.
        </small>
        {file && !headers.length && (
          <button onClick={() => run("columns")}>Read columns</button>
        )}
        {headers.length > 0 && (
          <>
            <h3>Map columns</h3>
            {importFields[kind].map((k) => (
              <SearchSelect
                key={k}
                label={headings[k]}
                value={String(mapping[k] ?? -1)}
                options={[
                  { id: "-1", name: "Unmapped" },
                  ...headers.map((h, i) => ({
                    id: String(i),
                    name: i + 1 + ". " + h,
                  })),
                ]}
                onChange={(v) => {
                  map({ ...mapping, [k]: Number(v) });
                  show(null);
                  setDone(false);
                }}
              />
            ))}
            <button onClick={() => run("preview")}>Preview rows</button>
          </>
        )}
        {result && (
          <>
            <p>
              {result.valid} valid · {result.invalid} skipped
            </p>
            <div className="table-wrap">
              <table>
                <caption>First 25 rows</caption>
                <thead>
                  <tr>
                    <th>Row</th>
                    {importFields[kind]
                      .filter((k) => mapping[k] >= 0)
                      .map((k) => (
                        <th key={k}>{headings[k]}</th>
                      ))}
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {result.preview.map((r) => (
                    <tr key={r.row}>
                      <td>{r.row}</td>
                      {importFields[kind]
                        .filter((k) => mapping[k] >= 0)
                        .map((k) => (
                          <td key={k}>{r.values[k]}</td>
                        ))}
                      <td>{r.error || "Valid"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {result.errors.length > 0 && (
              <button
                onClick={() =>
                  download(kind + "-errors.csv", [
                    ["Source row", "Name", "Reason"],
                    ...result.errors.map((r) => [
                      String(r.row),
                      r.name,
                      r.error,
                    ]),
                  ])
                }
              >
                Download errors
              </button>
            )}
            {!done && result.valid > 0 && (
              <button className="primary" onClick={() => run("import")}>
                Import valid rows
              </button>
            )}
          </>
        )}
        {file && (
          <button onClick={reset}>
            {done ? "Start another import" : "Cancel"}
          </button>
        )}
      </fieldset>
      <p role="status">{busy ? "Processing file…" : notice}</p>
    </section>
  );
}
