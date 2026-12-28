import { formatINR } from "../../lib/money";

type ReceiptData = {
  lab: { name: string; customerCode?: string };
  settings: {
    address?: string;
    phone?: string | null;
    gstin?: string | null;
    print?: { billOfSupply?: boolean };
  };
  invoice: {
    number: string;
    status?: string;
    createdAt: Date;
    subtotalPaise: bigint;
    discountPaise: bigint;
    totalPaise: bigint;
    paidPaise: bigint;
    duePaise: bigint;
  };
  patient: {
    name: string;
    ageDays: number;
    gender: string;
    phone?: string | null;
  };
  items: { name: string; pricePaise: bigint }[];
  payments: { mode: string; amountPaise: bigint }[];
};
function escape(value: unknown) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        character
      ]!,
  );
}
export function renderReceiptHtml(
  data: ReceiptData,
  paper: "a4" | "80mm" = "a4",
) {
  const thermal = paper === "80mm";
  const page = thermal
    ? `80mm ${Math.max(120, 90 + data.items.length * 9)}mm`
    : "A4";
  const receiptHeading = data.settings.print?.billOfSupply
    ? "<strong>Bill of Supply</strong><p>SAC 999316 · Exempt</p>"
    : "<strong>Payment receipt</strong>";
  const documentTitle =
    data.invoice.status === "cancelled" ? "Cancelled invoice" : "Receipt";
  const cancellationNotice =
    data.invoice.status === "cancelled"
      ? '<aside class="cancelled-notice" role="status" style="margin:14px 0;padding:12px;border:2px solid #b23b3b;background:#fff1f1;color:#872929"><strong>Cancelled invoice</strong><p>Original billing and payment history is shown below.</p></aside>'
      : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${documentTitle} ${escape(data.invoice.number)}</title><style>
    @page{size:${page};margin:${thermal ? "4mm" : "16mm"}}*{box-sizing:border-box}body{font:14px 'Noto Sans','Noto Sans Devanagari',sans-serif;color:#153c46;margin:0;line-height:1.5}main{max-width:${thermal ? "72mm" : "180mm"};margin:auto;padding:${thermal ? "0" : "6mm"}}header{border-bottom:2px solid #0b8581;padding-bottom:12px}h1{font-size:${thermal ? "19px" : "28px"};margin:0}p{margin:4px 0;font-size:12px}.patient{padding:16px 0;overflow-wrap:anywhere}table{width:100%;border-collapse:collapse;font-size:${thermal ? "11px" : "13px"}}th{text-align:left;background:#edf6f4}td,th{padding:9px 5px;border-bottom:1px solid #dbe8e6;overflow-wrap:anywhere}td:last-child,th:last-child{text-align:right}.totals{margin:18px 0 10px auto;max-width:280px}.totals div{display:flex;justify-content:space-between;gap:14px;font-size:12px;padding:4px 0}.total{font-weight:bold;border-top:1px solid #aacbc5}.muted{color:#637e85}footer{border-top:1px solid #dbe8e6;padding-top:15px;font-size:10px;text-align:center}@media print{button{display:none}}button{min-height:44px;padding:10px 18px;background:#0b8581;color:white;border:0;border-radius:6px;margin:16px 0}</style></head><body><main><header><h1>${escape(data.lab.name)}</h1><p>${data.lab.customerCode ? "Customer ID: " + escape(data.lab.customerCode) + "<br>" : ""}${escape(data.settings.address)}</p><p>${escape(data.settings.phone)}</p>${data.settings.gstin ? `<p>GSTIN ${escape(data.settings.gstin)}</p>` : ""}</header>${cancellationNotice}<div class="patient">${receiptHeading}<p>${escape(data.invoice.number)} · ${escape(data.invoice.createdAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }))}</p><p><strong>${escape(data.patient.name)}</strong></p><p>${Math.floor(data.patient.ageDays / 365)} years · ${escape(data.patient.gender)} · ${escape(data.patient.phone)}</p></div><table><thead><tr><th>Test</th><th>Amount</th></tr></thead><tbody>${data.items.map((item) => `<tr><td>${escape(item.name)}</td><td>${formatINR(item.pricePaise)}</td></tr>`).join("")}</tbody></table><div class="totals"><div><span>Subtotal</span><span>${formatINR(data.invoice.subtotalPaise)}</span></div><div><span>Discount</span><span>${formatINR(data.invoice.discountPaise)}</span></div><div class="total"><span>Total</span><span>${formatINR(data.invoice.totalPaise)}</span></div><div><span>Received</span><span>${formatINR(data.invoice.paidPaise)}</span></div><div><strong>Due</strong><strong>${formatINR(data.invoice.duePaise)}</strong></div></div><p class="muted">${data.payments.map((payment) => `${escape(payment.mode.toUpperCase())} ${formatINR(payment.amountPaise)}`).join(" · ")}</p><footer>Thank you for choosing ${escape(data.lab.name)}.<br>Powered by Tech Guru IT Solutions</footer></main></body></html>`;
}
