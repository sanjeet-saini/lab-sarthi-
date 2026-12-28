import {footerNote} from "../footer";
import type { ReportSnapshot } from "../../results/review";
import { CLASSIC_DISCLAIMER } from "../../../lib/classic-print";
import { PublicError } from "../../http-error";

type Assets = {
  fonts: string;
  logo: string | null;
  summaryHtml: string;
  letterhead: string | null;
  signatures: (string | null)[];
  footerImage: string | null;
  accreditation: string | null;
  qr: string | null;
  barcode: string | null;
};
type Escape = (value: unknown) => string;
const stamp = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata",
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
});
function date(value?: string | null) {
  if (!value) return "—";
  const parts = Object.fromEntries(
    stamp.formatToParts(new Date(value)).map((p) => [p.type, p.value]),
  );
  return `${parts.day}/${parts.month.slice(0, 3)}/${parts.year} ${parts.hour}:${parts.minute}${parts.dayPeriod.toUpperCase()}`;
}
function paper(mode: string, height: number, image: string | null) {
  if (!Number.isFinite(height) || height < 0 || height > 55)
    throw new PublicError("Invalid paper space");
  if (mode === "none") return "";
  return `<div class="paper" style="height:${height}mm">${mode === "image" && image ? `<img src="${image}" alt="">` : ""}</div>`;
}
function notes(text: string, e: Escape) {
  const lines = text.split(/\r?\n/);
  let html = "",
    cells: string[][] = [];
  function finishTable() {
    if (!cells.length) return;
    html +=
      '<table class="note-table"><tbody>' +
      cells
        .map(
          (row, i) =>
            "<tr>" +
            row
              .map((cell) =>
                i ? "<td>" + e(cell) + "</td>" : "<th>" + e(cell) + "</th>",
              )
              .join("") +
            "</tr>",
        )
        .join("") +
      "</tbody></table>";
    cells = [];
  }
  for (const line of lines) {
    if (line.includes("|"))
      cells.push(line.split("|").map((cell) => cell.trim()));
    else {
      finishTable();
      if (line.trim()) html += "<p>" + e(line) + "</p>";
    }
  }
  finishTable();
  return html;
}
export function classicReport(s: ReportSnapshot, a: Assets, e: Escape) {
  const o = s.settings.print,
    days = s.patient.ageDays;
  const code = s.lab.customerCode;
  const visit =
    code && s.invoice.visitNumber
      ? code + "." + s.invoice.visitNumber
      : s.invoice.number;
  const patient =
    code && s.patient.number
      ? code + "." + String(s.patient.number).padStart(8, "0")
      : "—";
  const doctor = s.invoice.doctorName?.trim().replace(/^dr(?:\.\s*|\s+)/i, "");
  const title = s.patient.salutation.replace(/\.$/, "");
  const sampleValues = (key: "receivedAt" | "collectedAt" | "accession") =>
    [
      ...new Set(
        s.samples.map((sample) =>
          key === "accession" ? (sample.accession ?? "—") : date(sample[key]),
        ),
      ),
    ].join(", ") || "—";
  const fields = [
    [
      "NAME",
      (title ? title + "." : "") + s.patient.name,
      "UHID NO/Visit ID",
      patient + "/" + visit,
    ],
    [
      "Age/Gender",
      Math.floor(days / 365) +
        " Y " +
        Math.floor((days % 365) / 30) +
        " M " +
        ((days % 365) % 30) +
        " D /" +
        s.patient.gender,
      "Collected",
      sampleValues("collectedAt"),
    ],
    [
      "Ref Doctor",
      doctor && doctor.toUpperCase() !== "SELF" ? "Dr." + doctor : "SELF",
      "Received",
      sampleValues("receivedAt"),
    ],
    [
      "Ref. Cust",
      s.invoice.referringCentre || s.lab.name,
      "Reported",
      date(s.approvedAt),
    ],
    ["Client Code", code || "—", "Barcode", sampleValues("accession")],
  ];
  const image = (src: string | null, cls: string, alt: string) =>
    src ? `<img class="${cls}" src="${src}" alt="${alt}">` : "";
  const cols =
    "<colgroup>" +
    [33, 16, 13, 22, 16].map((w) => `<col style="width:${w}%">`).join("") +
    "</colgroup>";
  const letterheadMode = o.letterheadMode ?? (a.letterhead ? "image" : "branded");
  const labContact = [s.settings.phone, s.settings.phone2, s.settings.email].filter(Boolean).map(e).join(" · ");
  const labBand = `<div class="lab-band">${image(a.logo,"tenant-mark","Lab logo")}<div><strong>${e(s.lab.name)}</strong><p>Laboratory investigation report</p></div><address>${e(s.settings.address)}<br>${labContact}</address></div>`;
  const header =
    (letterheadMode === "branded" ? labBand : paper(
      o.letterheadMode ?? (a.letterhead ? "image" : "space"),
      o.letterheadHeight ?? 33.5,
      a.letterhead,
    )) +
    '<table class="patient"><tbody>' +
    fields
      .map(
        (row) =>
          `<tr><th>${e(row[0])}</th><td>: ${e(row[1])}</td><th>${e(row[2])}</th><td>: ${e(row[3])}</td></tr>`,
      )
      .join("") +
    "</tbody></table>" +
    (o.showPanel !== false && s.invoice.panelName
      ? '<p class="panel-name">' + e(s.invoice.panelName) + "</p>"
      : "") +
    '<table class="columns">' +
    cols +
    "<tr>" +
    ["Test Name", "Result", "Unit", "Bio. Ref. Range", "Method"]
      .map((label) => "<th>" + label + "</th>")
      .join("") +
    "</tr></table>";
  const signatories = s.signatories
    .slice(0, 4)
    .map(
      (person, i) =>
        `<div class="sign">${image(a.signatures[i], "signature-image", "Signature")}<strong>${e(person.name)}</strong>${[
          person.qualification,
          person.designation,
          person.registration && "Reg. No: " + person.registration,
        ]
          .filter(Boolean)
          .map((v) => "<div>" + e(v) + "</div>")
          .join("")}</div>`,
    )
    .join("");
  const footer = `<div class="footer-row"><div class="signers">${signatories}</div><div class="accreditation">${image(a.accreditation, "seal", "Accreditation")}${e(o.accreditationNumber ?? s.settings.nabl)}</div>${image(a.qr, "qr", "Scan to verify report")}</div>${image(a.barcode, "barcode", "Visit barcode")}${paper(o.footerMode ?? "none", o.footerHeight ?? 8, a.footerImage)}`;
  const tests = o.departmentPages
    ? [...s.tests].sort((a, b) =>
        (a.department ?? "").localeCompare(b.department ?? ""),
      )
    : s.tests;
  const content = tests
    .map((t, i) => {
      const rows =
        t.parameters
          .map((p) => {
            const abnormal = ["H", "L", "CH", "CL"].includes(p.flag);
            const value =
              e(p.value) + (abnormal && o.showFlags ? " " + e(p.flag) : "");
            return `<tr><td>${e(p.name)}</td><td>${abnormal ? "<b>" + value + "</b>" : value}</td><td>${e(p.unit)}</td><td>${e(p.reportRange || p.reference)}</td><td>${e(p.method || t.method)}</td></tr>`;
          })
          .join("") +
        (t.calculated ?? [])
          .map(
            (p) =>
              `<tr><td>${e(p.name)}</td><td>${e(p.value)}</td><td>${e(p.unit)}</td><td></td><td>Calculated</td></tr>`,
          )
          .join("");
      const interpretation = [
        t.notes,
        ...new Set(t.parameters.map((p) => p.interpretation).filter(Boolean)),
      ]
        .filter(Boolean)
        .join("\n");
      const newPage =
        i > 0 &&
        (o.testPages ||
          (o.departmentPages && tests[i - 1].department !== t.department));
      return `<section class="test${newPage ? " new-page" : ""}"><h2>${e(t.name.toUpperCase())} , <small>${e(t.sampleType.toUpperCase())}</small></h2><table class="results">${cols}<tbody>${rows}</tbody></table>${t.referenceSource ? '<p class="source">Ref.for Biological Reference Intervals: ' + e(t.referenceSource) + "</p>" : ""}${interpretation ? '<div class="notes"><b><u>Interpretation Notes:-</u></b>' + notes(interpretation, e) + "</div>" : ""}</section>`;
    })
    .join("");
  const closing = `<section class="closing"><p>Printed On : ${date(new Date().toISOString())}, &nbsp; Sample Processed at : ${[s.lab.name, s.settings.address].filter(Boolean).map(e).join(", ")}</p>${s.pendingTests?.length ? "<p><b>Result/s to Follow:</b> " + s.pendingTests.map(e).join(", ") + "</p>" : ""}<h3>*** End Of Report ***</h3>${footerNote(o,e)}<aside><b>Disclaimer</b><p>${e(o.disclaimer ?? CLASSIC_DISCLAIMER)}</p></aside></section>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Report ${e(s.invoice.number)}</title><style>${a.fonts}</style><style id="classic-style">
*{box-sizing:border-box}body{margin:0;background:#fff;color:#111;font:9pt/1.2 Arial,Helvetica,'Noto Sans Devanagari',sans-serif;overflow-wrap:anywhere;-webkit-print-color-adjust:exact;print-color-adjust:exact}p,h2,h3{margin:0}table{width:100%;border-collapse:collapse;table-layout:fixed;text-align:left}th,td{vertical-align:top;padding:.45mm 1mm}th{text-align:left}tr{break-inside:avoid}.classic-header{padding-bottom:2mm}.paper{position:relative;overflow:hidden}.paper img{width:100%;height:100%;object-fit:contain}.paper img.full-sheet{position:absolute;left:0;top:0;width:100%;height:auto}.classic-footer .paper img.full-sheet{top:auto;bottom:0}
.patient{border:.5pt solid #999;font-size:8pt}.patient th{width:12%}.patient td{width:38%}.patient th:nth-child(3){border-left:.5pt solid #999;width:16%}.patient td:last-child{width:34%}.patient th,.patient td{padding:0 .6mm}.panel-name{text-align:center;font-weight:bold;margin:.5mm 0}.columns{background:#ededed}.columns th,.results td,.note-table td,.note-table th{border:.45pt solid #aaa}.columns th{font-size:8pt}.test{margin:2mm 0;break-inside:avoid}.test h2{font-size:10pt;break-after:avoid}.test h2 small{font-size:7pt}.results td,.closing aside p{white-space:pre-wrap}.results td{padding:${o.compact === false ? "1.3mm 1mm" : ".4mm .75mm"};${o.compact === false ? "" : "font-size:8pt;line-height:1.15"}}.source,.notes,.patient-summary,.closing aside{border:.5pt solid #aaa;padding:1.6mm}.notes,.source,.patient-summary,.closing{font-size:8pt}.notes p,.patient-summary p{margin:.5mm 0}.notes b{break-after:avoid}.note-table{margin:1mm 0}.note-table th{background:#eee}.patient-summary{margin:1.5mm 0}.patient-summary h2,.closing h3{font-size:9pt}.summary-test,.closing{break-inside:avoid}.closing h3{border-top:.6pt solid #333;text-align:center;margin:2mm 0;padding-top:1mm}.closing aside{font-size:7pt}.classic-footer{padding:5mm 0 7mm}.footer-row,.signers{display:flex;gap:2mm;align-items:flex-end}.signers{flex:1;flex-wrap:wrap}.sign{flex:1;min-width:20mm;font-size:8pt}.sign strong,.barcode,.signature-image,.seal{display:block}.signature-image{max-width:100%;height:11mm;object-fit:contain}.accreditation{max-width:29mm;text-align:center;font-size:7pt}.seal,.qr{width:19mm;height:19mm;object-fit:contain}.barcode{width:65mm;height:7mm;object-fit:fill;object-position:left;margin-top:1mm}.watermark{position:fixed;top:48%;width:100%;text-align:center;transform:rotate(-25deg);font-size:22pt;color:#aaa;opacity:.20;pointer-events:none}.new-page{break-before:page}
@page{size:A4 portrait}
.lab-band{margin-top:4mm;display:flex;align-items:center;gap:3mm;padding:3mm 0;border-top:1.4mm solid #135659;border-bottom:.45mm solid #135659;color:#103f47}.lab-band strong{font-size:16pt}.tenant-mark{width:14mm;height:14mm;object-fit:contain}.lab-band address{margin-left:auto;text-align:right;max-width:75mm;font:8.5pt/1.45 Arial,sans-serif}.lab-band p{font-size:8pt;margin-top:1mm}.classic-header .patient{background:#f0f6f6}.columns th{background:#e5efef;color:#153f46}.results td{border-bottom:.15mm solid #d9e5e5}
@media print{.classic-header,.classic-footer{width:192mm}.classic-footer{position:relative}.page-count{position:absolute;right:3mm;top:1mm;font:7pt Arial,sans-serif}}
@media screen{body{max-width:210mm;margin:auto;padding:0 2.5%}.columns th,.results td{overflow-wrap:anywhere}@media(max-width:480px){body{font-size:8pt}.patient{font-size:7pt}.patient th{width:15%}.patient td{width:35%}.paper{max-height:15mm}.columns th{font-size:7pt}}}
</style></head><body data-template="classic"><header class="classic-header">${header}</header>${o.watermark ? '<div class="watermark">' + e(o.watermark) + "</div>" : ""}<main>${content}${a.summaryHtml}${closing}</main><footer class="classic-footer">${footer}</footer></body></html>`;
}
