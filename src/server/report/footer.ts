import type { PrintSettings } from "../db/schema";
export function footerNote(p: PrintSettings, escape: (s: string) => string) {
  if (p.footer === false) return "";
  const colour = /^#[0-9a-f]{6}$/i.test(p.noteColour ?? "")
    ? p.noteColour
    : "#ad1929";
  return (
    (p.footerLines
      ? '<div style="white-space:pre-line">' + escape(p.footerLines) + "</div>"
      : "") +
    (p.noteText
      ? '<span style="display:inline-block;border-radius:12px;padding:2px 8px;border:1px solid;color:' +
        colour +
        '">' +
        escape(p.noteText) +
        "</span>"
      : "")
  );
}
