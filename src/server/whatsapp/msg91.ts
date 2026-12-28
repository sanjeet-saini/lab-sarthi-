import { eq } from "drizzle-orm";
import { decryptSecret } from "../auth/crypto";
import { platformSettings } from "../db/schema";
import { withPlatform } from "../db/tenant";
export type MsgConfig = {
  key: string;
  number: string;
  name: string;
  namespace: string;
  language: string;
};
export async function getMsgConfig() {
  const [p] = await withPlatform((t) =>
    t
      .select({ cfg: platformSettings.msg91Whatsapp })
      .from(platformSettings)
      .where(eq(platformSettings.id, 1)),
  );
  return p?.cfg ? decryptSecret<MsgConfig>(p.cfg) : null;
}
export async function sendWhatsAppCode(
  cfg: MsgConfig,
  to: string,
  code: string,
) {
  const component = { type: "text", value: code };
  const response = await fetch(
    "https://control.msg91.com/api/v5/whatsapp/whatsapp-outbound-message/bulk/",
    {
      method: "POST",
      signal: AbortSignal.timeout(10000),
      headers: { authkey: cfg.key, "content-type": "application/json" },
      body: JSON.stringify({
        integrated_number: cfg.number.replace(/\D/g, ""),
        content_type: "template",
        payload: {
          messaging_product: "whatsapp",
          type: "template",
          template: {
            name: cfg.name,
            namespace: cfg.namespace,
            language: { code: cfg.language, policy: "deterministic" },
            to_and_components: [
              {
                to: [to.replace(/\D/g, "")],
                components: {
                  body_1: component,
                  button_1: { subtype: "url", type: "text", value: code },
                },
              },
            ],
          },
        },
      }),
    },
  );
  if (!response.ok || (await response.json()).type === "error")
    throw new Error("WhatsApp code delivery failed.");
}
