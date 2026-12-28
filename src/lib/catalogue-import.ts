export const resultTypes = ["numeric", "text", "mixed", "options"] as const;
export type ResultType = typeof resultTypes[number];
export function isResultType(value: unknown): value is ResultType {
  return resultTypes.some(type => type === value);
}

/** Read CSV from spreadsheets, including escaped quotes and CRLF. */
export function parseCatalogueCsv(source: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false, closed = false;
  const finishCell = () => { row.push(cell.trim()); cell = ""; closed = false; };
  const finishRow = () => { finishCell(); if (row.some(Boolean)) rows.push(row); row = []; };
  source = source.replace(/^\uFEFF/, "");
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (source[i + 1] === '"') { cell += '"'; i++; }
      else { quoted = false; closed = true; }
    } else if (c === ",") finishCell();
    else if (c === "\n" || c === "\r") { finishRow(); if (c === "\r" && source[i+1] === "\n") i++; }
    else if (c === '"' && !cell && !closed) quoted = true;
    else if (closed || c === '"') throw new Error("Unexpected character in quoted CSV cell");
    else cell += c;
  }
  if (quoted) throw new Error("Unclosed CSV quote");
  finishRow();
  if (rows.length < 2 || rows.length > 1001 || rows.some(r => r.length !== rows[0].length))
    throw new Error("Use a header and 1 to 1,000 rows with matching column counts");
  return rows;
}
