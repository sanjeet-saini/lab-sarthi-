import { marketingConfig as contact } from "@/lib/marketing-config";

export interface EmailContent {
  subject: string;
  preheader: string;
  eyebrow: string;
  heading: string;
  body: string;
  code?: string;
  action?: { label: string; href: string };
  details?: string[];
  note?: string;
  reason?: string;
}

export function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, char =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
}

const font = "'Segoe UI',Arial,Helvetica,sans-serif";
const table = 'role="presentation" cellpadding="0" cellspacing="0" border="0"';
const expiry = "Expires in 10 minutes";
const brand = "Lab Sarthi · Tech Guru IT Solutions";

export function renderEmail(content: EmailContent, accountCode?: string) {
  const { subject, preheader, eyebrow, heading, body, code, action, note, reason } = content;
  const details = [...(content.details ?? []), ...(accountCode ? [accountCode] : [])];
  const link = (href: string, label: string) =>
    `<a href="${escapeHtml(href)}" style="color:#0d9488;text-decoration:none;">${escapeHtml(label)}</a>`;
  const footer = [
    contact.phone && link(contact.phoneHref, contact.phone),
    link("mailto:" + contact.supportEmail, contact.supportEmail),
    contact.whatsappHref && link(contact.whatsappHref, "Chat on WhatsApp"),
    link(contact.origin, new URL(contact.origin).hostname),
  ].filter(Boolean).join(" &nbsp;·&nbsp; ");

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${escapeHtml(subject)}</title>
<style>@media(max-width:480px){.inset{padding-left:18px!important;padding-right:18px!important}.digits{padding:16px!important;letter-spacing:6px!important}}</style></head>
<body style="margin:0;padding:0;background:#eef4f3;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#eef4f3;mso-hide:all;">${escapeHtml(preheader)}</div>
<table ${table} width="100%" style="background:#eef4f3;"><tr><td align="center" style="padding:32px 12px;">
<!--[if mso]><table role="presentation" width="560"><tr><td><![endif]-->
<table ${table} width="100%" style="max-width:560px;table-layout:fixed;font-family:${font};">
<tr><td align="center" style="padding:0 0 20px;"><table ${table}><tr>
<td width="40" height="40" style="background:#d7f3ee;border-radius:10px;text-align:center;color:#0d9488;font:700 26px/40px Arial,sans-serif;"><img src="${contact.origin}/email-mark.png" alt="+" width="40" height="40" style="display:block;border:0;"></td>
<td style="padding-left:10px;font:400 22px/1 ${font};color:#0f5f58;">Lab <b style="color:#0d9488;">Sarthi</b></td></tr></table></td></tr>
<tr><td style="background:#fff;border-radius:16px;box-shadow:0 2px 12px rgba(15,95,88,.08);overflow:hidden;">
<table ${table} width="100%" style="table-layout:fixed;">
<tr><td style="height:6px;background:#0d9488;background-image:linear-gradient(90deg,#0d9488,#14b8a6,#34d399);font-size:0;line-height:0;">&nbsp;</td></tr>
<tr><td class="inset" style="padding:36px 40px 8px;font-family:${font};">
<p style="margin:0 0 6px;font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#0d9488;font-weight:700;">${escapeHtml(eyebrow)}</p>
<h1 style="margin:0 0 14px;font-size:24px;line-height:1.3;color:#12302d;">${escapeHtml(heading)}</h1>
<p style="margin:0 0 8px;font-size:15px;line-height:1.6;color:#4a6461;overflow-wrap:anywhere;word-break:break-word;">${escapeHtml(body)}</p></td></tr>
${code ? `<tr><td align="center" class="inset" style="padding:24px 40px;"><table ${table} style="background:#f0faf8;border:1px dashed #5ec8b8;border-radius:12px;">
<tr><td class="digits" style="padding:18px 32px;font:700 36px/1 ${font};letter-spacing:10px;color:#0f5f58;text-align:center;">${escapeHtml(code)}</td></tr></table>
<p style="margin:12px 0 0;font:13px/1.5 ${font};color:#6b8380;">&#9201; Expires in <b style="color:#12302d;">10 minutes</b></p></td></tr>` : ""}
${details.length ? `<tr><td class="inset" style="padding:8px 40px 20px;font:14px/1.6 ${font};color:#4a6461;overflow-wrap:anywhere;word-break:break-word;">${details.map(line => escapeHtml(line).replace(/\r?\n/g, "<br>")).join("<br>")}</td></tr>` : ""}
${action ? `<tr><td align="center" class="inset" style="padding:4px 40px 28px;"><table ${table}><tr>
<td bgcolor="#0d9488" style="border-radius:10px;mso-padding-alt:14px 28px;"><a href="${escapeHtml(action.href)}" style="display:inline-block;padding:14px 28px;font:600 15px/16px ${font};color:#fff;text-decoration:none;border-radius:10px;">${escapeHtml(action.label)}</a></td>
</tr></table></td></tr>` : ""}
${note ? `<tr><td class="inset" style="padding:0 40px 32px;"><table ${table} width="100%" style="background:#fff8ec;border-radius:10px;"><tr><td style="padding:14px 16px;font:13px/1.55 ${font};color:#7a5a1e;"><b>Security note</b> &nbsp;${escapeHtml(note)}</td></tr></table></td></tr>` : ""}
</table></td></tr>
<tr><td align="center" style="padding:24px 16px 8px;font:12px/1.7 ${font};color:#6b8380;"><b style="color:#3c5653;">Lab Sarthi</b> · Tech Guru IT Solutions<br>${escapeHtml(contact.address)}<br>${footer}</td></tr>
${reason ? `<tr><td align="center" style="padding:0 16px 24px;font:11px/1.6 ${font};color:#94a8a5;">${escapeHtml(reason)}</td></tr>` : ""}
</table><!--[if mso]></td></tr></table><![endif]--></td></tr></table></body></html>`;

  const text = [heading, body, code && `Your code is ${code}.\n${expiry}.`, ...details,
    action && action.label + "\n" + action.href, note,
    [brand, contact.address, contact.phone, contact.supportEmail, contact.whatsapp && "Chat on WhatsApp\nhttps://wa.me/" + contact.whatsapp, contact.origin].filter(Boolean).join("\n"),
    reason].filter(Boolean).join("\n\n");
  return { subject, html, text };
}
