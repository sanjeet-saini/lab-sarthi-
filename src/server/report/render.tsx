import {footerNote} from "./footer";
import { languages, overall, blockText, summaryTitle, summaryFooter } from "../../lib/patient-summary";
import { readFile, realpath, stat } from "node:fs/promises";
import { isAbsolute, relative, resolve } from "node:path";
import QRCode from "qrcode";
import bwipjs from "bwip-js/node";
import type { ReportSnapshot } from "../results/review";
import { PublicError } from "../http-error";
import { modernStyles } from "./templates/modern";
import { legacyClassicStyles } from "./templates/legacy-classic";
import { classicReport } from "./templates/classic";
import { letterheadStyles } from "./templates/letterhead";

export function reportDataRoot(): string {
  return resolve(process.env.DATA_DIR || resolve(process.cwd(), "data"));
}
export function escapeReportText(value: unknown): string {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        character
      ]!,
  );
}
function inside(root: string, file: string): boolean {
  const path = relative(root, file);
  return !!path && !path.startsWith("..") && !isAbsolute(path);
}
async function imageData(
  labId: string,
  stored: string | undefined | null,
): Promise<string | null> {
  if (!stored) return null;
  if (/^[a-z][a-z\d+.-]*:/i.test(stored) && !/^[a-z]:[\\/]/i.test(stored))
    throw new PublicError("A report image must be a saved lab upload");
  const uploadRoot = resolve(reportDataRoot(), "uploads", labId);
  const file = isAbsolute(stored)
    ? resolve(stored)
    : resolve(reportDataRoot(), stored);
  if (!inside(uploadRoot, file) || !/\.(png|jpe?g)$/i.test(file))
    throw new PublicError("A report image must be a saved lab upload");
  const [realRoot, realFile] = await Promise.all([
    realpath(uploadRoot),
    realpath(file),
  ]);
  if (!inside(realRoot, realFile))
    throw new PublicError("A report image must be a saved lab upload");
  const metadata = await stat(realFile);
  if (!metadata.isFile() || metadata.size > 8 * 1024 * 1024)
    throw new PublicError("Report images must be at most 8 MB");
  const bytes = await readFile(realFile);
  const mime = bytes
    .subarray(0, 8)
    .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    ? "image/png"
    : bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
      ? "image/jpeg"
      : null;
  if (!mime)
    throw new PublicError("Only PNG and JPEG report images are supported");
  return `data:${mime};base64,${bytes.toString("base64")}`;
}
let embeddedFonts: Promise<string> | undefined;
async function fontCss(): Promise<string> {
  embeddedFonts ??= Promise.all(
    ["NotoSans", "NotoSansDevanagari"].map(async (name) => {
      const font = await readFile(
        resolve(process.cwd(), "public", "fonts", `${name}.ttf`),
      );
      const family = name === "NotoSans" ? "Noto Sans" : "Noto Sans Devanagari";
      return `@font-face{font-family:'${family}';src:url(data:font/ttf;base64,${font.toString("base64")}) format('truetype');font-weight:100 900;font-display:block}`;
    }),
  ).then((fonts) => fonts.join("\n"));
  return embeddedFonts;
}
const e = escapeReportText;
function printedAge(days: number) {
  const years = Math.floor(days / 365),
    months = Math.floor((days % 365) / 30),
    remaining = (days % 365) % 30;
  return years
    ? `${years} y ${months} m`
    : months
      ? `${months} m ${remaining} d`
      : `${remaining} d`;
}
function printedDate(value: string | null | undefined) {
  return value
    ? new Date(value).toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "—";
}

export async function renderReportHtml(
  snapshot: ReportSnapshot,
  token: string,
): Promise<string> {
  if (
    !/^[a-f\d-]{36}$/i.test(snapshot.lab.id) ||
    !/^[A-Za-z0-9_-]{22}$/.test(token)
  )
    throw new PublicError("Invalid report");
  const options = snapshot.settings.print;
  const accent = snapshot.settings.accent ?? "#0d9488";
  if (!/^#[a-f\d]{6}$/i.test(accent))
    throw new PublicError("Choose a valid report accent colour");
  const template = options.template ?? "classic";
  if (!["modern", "classic", "classic-legacy", "letterhead"].includes(template))
    throw new PublicError("Choose a supported report template");
  const top = options.topMm ?? 16,
    bottom = options.bottomMm ?? 22;
  if (
    !Number.isFinite(top) ||
    !Number.isFinite(bottom) ||
    top < 5 ||
    top > 100 ||
    bottom < 10 ||
    bottom > 90 ||
    top + bottom > 180
  )
    throw new PublicError("Check the report content margins");
  const [fonts, letterhead, logo, signatures] = await Promise.all([
    fontCss(),
    imageData(snapshot.lab.id, template === "classic" && options.letterheadMode && options.letterheadMode !== "image" ? null : options.letterhead),
    imageData(snapshot.lab.id, template === "classic" && (options.letterheadMode ?? (options.letterhead ? "image" : "branded")) !== "branded" ? null : options.logo),
    Promise.all(
      snapshot.signatories
        .slice(0, 4)
        .map((signatory) => imageData(snapshot.lab.id, signatory.image)),
    ),
  ]);
  const reportUrl = new URL(
    `/r/${token}`,
    process.env.APP_URL || "https://app.labsarthi.in",
  ).toString();
  const qr =
    options.qr === false
      ? null
      : await QRCode.toDataURL(reportUrl, {
          width: 180,
          margin: 1,
          errorCorrectionLevel: "M",
        });
  const barcode =
    options.barcode === false
      ? null
      : `data:image/svg+xml;base64,${Buffer.from(bwipjs.toSVG({ bcid: "code128", text: template === "classic" && snapshot.invoice.visitNumber && snapshot.lab.customerCode ? snapshot.lab.customerCode + "." + snapshot.invoice.visitNumber : snapshot.invoice.number, scale: 2, height: 9, includetext: template !== "classic", textsize: 9, textxalign: "center" })).toString("base64")}`;
  const theme = template === "classic-legacy" ? legacyClassicStyles : template === "letterhead"
        ? letterheadStyles
        : modernStyles;
  const showGeneratedHeader = options.header !== false && !letterhead;
  const mode =
    options.mode === "greyscale"
      ? "filter:grayscale(1)"
      : options.mode === "monochrome"
        ? "filter:grayscale(1) contrast(1.8)"
        : "";
  const flagColours =
    options.colours !== false && (!options.mode || options.mode === "colour");
  const ordered=options.departmentPages?[...snapshot.tests].sort((a,b)=>(a.department??"").localeCompare(b.department??"")):snapshot.tests;
  const summary=snapshot.summary;
  const summaryHtml=options.includeSummary!==false && summary ? languages(summary).map(lang=>
    `<section class="patient-summary" lang="${lang}"><h2>${e(summaryTitle[lang])}</h2><p>${e(overall(summary,lang))}</p>${summary.blocks.map(b=>`<p class="summary-test"><strong>${e(b.name)}</strong> ${e(blockText(b,lang))}</p>`).join("")}<p class="summary-footer">${e(summaryFooter[lang])}</p></section>`).join(""):"";
  if (template === "classic") {
    const [footerImage, accreditation] = await Promise.all([
      imageData(snapshot.lab.id, options.footerMode === "image" ? options.footerImage : null),
      imageData(snapshot.lab.id, options.accreditationLogo),
    ]);
    return classicReport(snapshot, {fonts, letterhead, logo, signatures, accreditation, footerImage, qr, barcode, summaryHtml}, e);
  }
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Report ${e(snapshot.invoice.number)}</title><style>
${fonts}:root{--report-accent:${accent}}
@page{size:A4 portrait;margin:${top}mm 14mm ${bottom}mm}*{box-sizing:border-box}html{print-color-adjust:exact;-webkit-print-color-adjust:exact}body{margin:0;color:#183b46;font:11px 'Noto Sans','Noto Sans Devanagari',sans-serif;line-height:1.5;${mode}}main{position:relative;z-index:1}h1,h2,p{margin:0}.letterhead{position:fixed;z-index:-2;left:-14mm;top:-${top}mm;width:210mm;height:297mm;object-fit:fill}.watermark{position:fixed;z-index:-1;top:100mm;left:0;width:100%;font-size:45px;text-align:center;transform:rotate(-30deg);color:#dbe8e9;opacity:.5}.report-heading{display:flex;gap:5mm;align-items:center;margin-bottom:5mm;break-inside:avoid}.report-heading>div{flex:1}.lab-logo{width:20mm;max-height:22mm;object-fit:contain}.lab-name{font-size:26px;font-weight:750;line-height:1.2;overflow-wrap:anywhere}.lab-meta{font-size:9px;line-height:1.6;margin-top:2mm;overflow-wrap:anywhere}.report-label{font-size:9px;text-transform:uppercase;letter-spacing:1.5px;color:#426b77;margin-top:3mm}.patient{display:grid;grid-template-columns:1.25fr 1fr;gap:2mm 7mm;padding:4mm;margin-bottom:5mm;break-inside:avoid}.patient p{overflow-wrap:anywhere}.patient-name{font-weight:750;font-size:14px}.field-label{display:block;color:#5a7680;text-transform:uppercase;font-size:8px;letter-spacing:.6px}.test{margin-top:5mm}.test-title{font-size:14px;font-weight:750;margin-bottom:2mm;break-after:avoid}.test-meta{font-size:9px;color:#526d76;margin-bottom:2mm;overflow-wrap:anywhere}table{width:100%;border-collapse:collapse;table-layout:fixed}thead{display:table-header-group}th{text-align:left;font-size:9px;font-weight:750;text-transform:uppercase;letter-spacing:.5px}td,th{padding:2.5mm 2mm;border-bottom:1px solid #dce7e9;vertical-align:top;overflow-wrap:anywhere}tr{break-inside:avoid}th:nth-child(1){width:38%}th:nth-child(2){width:18%}th:nth-child(3){width:16%}th:nth-child(4){width:28%}.result{font-size:12px;font-weight:750;white-space:pre-wrap}.flag{font-size:9px;margin-left:1.5mm}.flag-H,.flag-CH{${flagColours ? "color:#b4243d" : "color:#183b46"}}.flag-L,.flag-CL{${flagColours ? "color:#1766a7" : "color:#183b46"}}.flag-CH,.flag-CL{font-weight:900}.interpretation{font-size:8px;line-height:1.5;margin-top:1mm;color:#5a727a}.signatures{display:flex;justify-content:flex-end;gap:5mm;flex-wrap:wrap;margin-top:10mm;break-inside:avoid}.signature{flex:0 1 37mm;min-width:28mm;text-align:center;overflow-wrap:anywhere}.signature-image{height:15mm;max-width:35mm;object-fit:contain}.signature-line{padding-top:2mm;border-top:1px solid #aac3ca;margin-top:2mm}.signature strong{font-size:10px}.signature p{font-size:9px}.report-footer{display:flex;gap:4mm;align-items:flex-end;border-top:1px solid #bed3d8;margin-top:7mm;padding-top:4mm;break-inside:avoid}.footer-copy{flex:1;font-size:8px;overflow-wrap:anywhere;white-space:pre-wrap}.qr{width:24mm;height:24mm}.barcode{width:48mm;max-height:19mm;object-fit:contain}.end-report{font-size:8px;text-align:center;color:#5a727a;margin-top:5mm;letter-spacing:1px}.powered{font-size:7px;color:#6d858c;margin-top:2mm;text-align:center}${theme}
h2,.test-meta{break-after:avoid}.short-test,.summary-test{break-inside:avoid}.patient-summary{margin-top:3mm;padding:2mm;border:1px solid #b9c7cc;font-size:9pt}.patient-summary h2,.department{font-size:11pt}.patient-summary p{margin:1mm 0}.summary-footer{border-top:1px solid #ccc;padding-top:1mm}
${options.compact!==false ? 'body{font-size:9pt;line-height:1.22}.lab-name{font-size:16pt}.patient{padding:2mm;margin-bottom:2mm;gap:1mm 4mm}.report-heading{padding:1mm 0;margin-bottom:2mm}.test{margin-top:2mm}.test-title{font-size:10pt;margin-bottom:.5mm}.test-meta{margin:0 0 .6mm}.test td,.test th{padding:.65mm 1mm;font-size:9pt;line-height:1.18}.interpretation,.test-meta,.lab-meta,.field-label,.result,.signature p,.footer-copy{font-size:9pt}.interpretation{line-height:1.15}.single-test{display:inline-block;width:49%;vertical-align:top;margin-right:1%}.signatures{margin-top:3mm}.signature-empty{display:none}.qr{width:15mm;height:15mm}.report-footer{margin-top:2mm;padding-top:1mm}.end-report,.powered{margin-top:1mm}' : ''}
</style></head><body data-template="${template}">${letterhead ? `<img class="letterhead" src="${letterhead}" alt="">` : ""}${options.watermark ? `<div class="watermark">${e(options.watermark)}</div>` : ""}<main>
${showGeneratedHeader ? `<header class="report-heading">${logo ? `<img class="lab-logo" src="${logo}" alt="">` : ""}<div><h1 class="lab-name">${e(snapshot.lab.name)}</h1><p class="lab-meta">${e(snapshot.settings.address)}<br>${[snapshot.settings.phone, snapshot.settings.phone2, snapshot.settings.email].filter(Boolean).map(e).join(" · ")}<br>${[snapshot.settings.registration && `Registration ${snapshot.settings.registration}`, snapshot.settings.nabl && `NABL ${snapshot.settings.nabl}`, snapshot.settings.iso && `ISO ${snapshot.settings.iso}`].filter(Boolean).map(e).join(" · ")}</p><p class="report-label">Laboratory investigation report</p></div></header>` : ""}
<section class="patient"><div><span class="field-label">Patient</span><p class="patient-name">${e(snapshot.patient.salutation)} ${e(snapshot.patient.name)}</p><p>${e(printedAge(snapshot.patient.ageDays))} · ${e(snapshot.patient.gender === "M" ? "Male" : snapshot.patient.gender === "F" ? "Female" : "Other")}</p></div><div><span class="field-label">Report / invoice</span><p><strong>${e(snapshot.invoice.number)}</strong></p><p>${e(printedDate(snapshot.approvedAt))}</p></div><div><span class="field-label">Referred by</span><p>${e(snapshot.invoice.doctorName || "Self")}</p></div><div><span class="field-label">Registered</span><p>${e(printedDate(snapshot.invoice.createdAt))}</p></div>${snapshot.patient.address ? `<div><span class="field-label">Address</span><p>${e(snapshot.patient.address)}</p></div>` : ""}${options.collectionTime ? `<div><span class="field-label">Collected</span><p>${snapshot.samples.map((sample) => e(printedDate(sample.collectedAt))).join("<br>")}</p></div>` : ""}</section>
${ordered.map((test,index) => `${options.departmentPages && (index===0 || ordered[index-1].department!==test.department) ? '<h2 class="department"'+(index?' style="break-before:page"':'')+'>'+e(test.department??"Laboratory")+'</h2>':""}<section class="test ${test.parameters.length<=14?"short-test":""} ${test.parameters.length===1?"single-test":""}"><h2 class="test-title">${e(test.name)}</h2><p class="test-meta">Specimen: ${e(test.sampleType)}${options.method && test.method ? ` · Method: ${e(test.method)}` : ""}${options.tat ? ` · Turnaround: ${test.tatHours} hours` : ""}</p><table><thead><tr><th>Parameter</th><th>Result</th><th>Unit</th><th>Reference interval</th></tr></thead><tbody>${test.parameters.map((parameter) => `<tr><td>${e(parameter.name)}${parameter.interpretation ? `<p class="interpretation">${e(parameter.interpretation)}</p>` : ""}</td><td class="result flag-${["H", "L", "CH", "CL"].includes(parameter.flag) ? parameter.flag : "N"}">${e(parameter.value)}${parameter.flag !== "N" ? `<span class="flag">${e(parameter.flag)}</span>` : ""}</td><td>${e(parameter.unit)}</td><td>${e(parameter.reference)}</td></tr>`).join("")}</tbody></table></section>`).join("")}
${summaryHtml}
<section class="signatures">${snapshot.signatories
    .slice(0, 4)
    .map(
      (signatory, index) =>
        `<div class="signature">${signatures[index] ? `<img class="signature-image" src="${signatures[index]}" alt="Signature">` : '<div class="signature-empty" style="height:15mm"></div>'}<div class="signature-line"><strong>${e(signatory.name)}</strong><p>${e(signatory.qualification)}</p>${signatory.approving ? "<p>Authorised signatory</p>" : ""}</div></div>`,
    )
    .join("")}</section>
${options.footer !== false || qr || barcode ? `<footer class="report-footer"><div class="footer-copy">${footerNote(options,e)}${options.footer !== false ? e(options.disclaimer || "") : ""}</div>${barcode ? `<img class="barcode" src="${barcode}" alt="Invoice barcode">` : ""}${qr ? `<img class="qr" src="${qr}" alt="Scan to verify report">` : ""}</footer>` : ""}<p class="end-report">End of report</p>${process.env.NEXT_PUBLIC_LAB_NAME ? "" : '<p class="powered">Powered by Tech Guru IT Solutions</p>'}</main></body></html>`;
}
