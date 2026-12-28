import type { MailMessage } from "../auth/mailer";

function mailbox(value: string) {
  const match = value.match(/^\s*(.*?)\s*<([^<>]+)>\s*$/);
  return match
    ? { address: match[2].trim(), name: match[1].replace(/^"|"$/g, "") }
    : { address: value.trim(), name: "" };
}

export async function sendZohoEmail(message: MailMessage): Promise<void> {
  const key = process.env.ZOHO_EMAIL_API_KEY!.trim();
  const url = new URL(process.env.ZOHO_EMAIL_API_URL || "https://cpaas.zoho.in/v1.1/email");
  if (url.protocol !== "https:" || url.username || url.password)
    throw new Error("Zoho email API requires an HTTPS URL without credentials");
  const body = JSON.stringify({
    from: { address: mailbox(process.env.SMTP_FROM || "noreply@labsarthi.in").address, name: "Lab Sarthi" },
    to: [{ email_address: mailbox(message.to) }],
    subject: message.subject,
    htmlbody: message.html,
    textbody: message.text,
    ...(message.replyTo ? { reply_to: [mailbox(message.replyTo)] } : {}),
  });
  // Provider errors can reflect request data. Redact before logging or throwing.
  const safe = (value: unknown) => {
    let text = typeof value === "string" ? value : "unknown";
    for (const secret of [key, body, message.text, message.html].filter(Boolean) as string[])
      text = text.split(secret).join("[redacted]");
    return text.replace(/[\r\n]/g, " ").slice(0, 300);
  };
  for (let attempt = 0; attempt < 3; attempt++) {
    let response: Response;
    let result: { data?: { code?: string; message?: string }[]; code?: string; message?: string } = {};
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      response = await fetch(url, {
        method: "POST",
        redirect: "error",
        headers: { accept: "application/json", "content-type": "application/json", authorization: key },
        body,
        signal: controller.signal,
      });
      result = await response.json().catch((error: unknown) => {
        if (error instanceof SyntaxError) return {};
        throw error;
      }) ?? {};
    } catch {
      if (attempt === 2) {
        console.error("Zoho email delivery failed: status=network code=NETWORK_ERROR");
        throw new Error("Zoho email delivery failed: network error or 10s timeout");
      }
      clearTimeout(timer);
      await new Promise((resolve) => setTimeout(resolve, 250 * 2 ** attempt));
      continue;
    } finally {
      clearTimeout(timer);
    }
    const code = result.data?.[0]?.code ?? result.code;
    if (response.ok && result.data?.[0]?.code === "EM_104") return;
    const error = `Zoho email delivery failed: status=${response.status} code=${safe(code)} message=${safe(result.data?.[0]?.message ?? result.message)}`;
    console.error(error);
    if (response.status < 500 || response.status > 599 || attempt === 2)
      throw new Error(error);
    await new Promise((resolve) => setTimeout(resolve, 250 * 2 ** attempt));
  }
}
