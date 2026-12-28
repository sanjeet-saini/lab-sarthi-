import bwipjs from "bwip-js/node";
import { PublicError } from "../http-error";

function escape(value: string) {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        character
      ]!,
  );
}
export async function renderLabelHtml(input: {
  accession: string;
  patientName: string;
  testCodes: string[];
  widthMm?: number;
  heightMm?: number;
}): Promise<string> {
  const width = input.widthMm ?? 50,
    height = input.heightMm ?? 25;
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width < 30 ||
    width > 100 ||
    height < 15 ||
    height > 100 ||
    !/^\d{6}-\d{4}$/.test(input.accession)
  )
    throw new PublicError("Invalid label dimensions or accession");
  const barcode = bwipjs.toSVG({
    bcid: "code128",
    text: input.accession,
    height: Math.min(9, height / 3),
    scale: 2,
    includetext: false,
  });
  const nameSize =
    input.patientName.length > 100 ? 6 : input.patientName.length > 65 ? 7 : 10;
  const barcodeHeight =
    input.patientName.length > 65
      ? Math.min(7, height / 3)
      : Math.min(10, height / 2);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sample ${escape(input.accession)}</title><style>@page{size:${width}mm ${height}mm;margin:1.5mm}*{box-sizing:border-box}body{margin:0;font:9px 'Noto Sans','Noto Sans Devanagari',sans-serif;color:#111}main{width:${width - 3}mm;min-height:${height - 3}mm;overflow-wrap:anywhere}strong{display:block;font-size:${nameSize}px;line-height:1.2}svg{display:block;width:100%;height:${barcodeHeight}mm}p{margin:1px 0;font-size:8px;line-height:1.2}.accession{font-weight:700;font-size:10px;letter-spacing:1px}</style></head><body><main><strong>${escape(input.patientName)}</strong>${barcode}<p class="accession">${escape(input.accession)}</p><p>${input.testCodes.map(escape).join(" · ")}</p></main></body></html>`;
}
