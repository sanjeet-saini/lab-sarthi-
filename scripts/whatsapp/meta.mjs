import { createHmac } from "node:crypto";
const graph = "https://graph.facebook.com/v27.0/";
export function metaFailure(code) {
  if ([190, 102, 10, 200].includes(code))
    return "Reconnect Meta with a valid token and WhatsApp permissions.";
  if ([132001, 132000, 132012, 132015, 132016].includes(code))
    return "Select an approved Utility template with a document header and three body variables.";
  if (code === 131026)
    return "Confirm that the recipient uses WhatsApp on this number.";
  return "Meta could not complete this request. Check the account and template in WhatsApp Manager.";
}
async function call(path, cfg, options = {}) {
  const { token, secret } = cfg;
  const url = new URL(graph + path);
  url.searchParams.set(
    "appsecret_proof",
    createHmac("sha256", secret).update(token).digest("hex"),
  );
  const response = await fetch(url, {
    ...options,
    headers: { Authorization: "Bearer " + token, ...options.headers },
    signal: AbortSignal.timeout(20000),
  });
  const body = await response.json();
  if (!response.ok || body.error)
    throw Object.assign(new Error(metaFailure(body.error?.code)), {
      rejected:
        response.status >= 400 &&
        response.status < 500 &&
        body.error?.code !== 131026,
    });
  return body;
}
async function list(edge, cfg, fields) {
  const rows = [];
  let after;
  do {
    const params = new URLSearchParams({
      fields,
      limit: "100",
      ...(after ? { after } : {}),
    });
    const result = await call(edge + "?" + params, cfg);
    rows.push(...result.data);
    after = result.paging?.next && result.paging?.cursors?.after;
  } while (after);
  return rows;
}
export async function verifyMeta(cfg) {
  const numbers = await list(
    cfg.waba + "/phone_numbers",
    cfg,
    "id,display_phone_number",
  );
  if (!numbers.some((n) => n.id === cfg.number))
    throw new Error(
      "This phone number ID does not belong to the business account.",
    );
  const items = await list(
    cfg.waba + "/message_templates",
    cfg,
    "name,language,status,category,components",
  );
  return items
    .filter((t) => t.status === "APPROVED")
    .map((t) => {
      const components = t.components || [],
        body = components.find((c) => c.type === "BODY")?.text || "";
      const compatible =
        t.category === "UTILITY" &&
        components.some(
          (c) => c.type === "HEADER" && c.format === "DOCUMENT",
        ) &&
        components.every((c) =>
          ["HEADER", "BODY", "FOOTER"].includes(c.type),
        ) &&
        (body.match(/\{\{[^}]+\}\}/g) || []).join(",") === "{{1}},{{2}},{{3}}";
      return { name: t.name, language: t.language, body, compatible };
    });
}
/** @returns {import("../../src/lib/wa-messages").WhatsAppSender} */
export function metaSender(cfg, template) {
  return {
    async send(job) {
      const data = new FormData();
      data.set("messaging_product", "whatsapp");
      data.set(
        "file",
        new Blob([job.pdf], { type: "application/pdf" }),
        "report.pdf",
      );
      const media = await call(cfg.number + "/media", cfg, {
        method: "POST",
        body: data,
      });
      const payload = {
        messaging_product: "whatsapp",
        to: job.phone.replace(/\D/g, ""),
        type: "template",
        template: {
          name: template.name,
          language: { code: template.language },
          components: [
            {
              type: "header",
              parameters: [
                {
                  type: "document",
                  document: { id: media.id, filename: "report.pdf" },
                },
              ],
            },
            {
              type: "body",
              parameters: [job.patient, job.lab, job.link].map((text) => ({
                type: "text",
                text,
              })),
            },
          ],
        },
      };
      const result = await call(cfg.number + "/messages", cfg, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      return result.messages[0].id;
    },
  };
}
