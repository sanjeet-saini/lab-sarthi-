import { createHmac, timingSafeEqual } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { withPlatform } from "@/server/db/tenant";
import { notifications, users } from "@/server/db/schema";
import { sendMail } from "@/server/auth/mailer";
import { marketingConfig } from "@/lib/marketing-config";
export async function POST(req: Request) {
  const body = await req.text(),
    key = process.env.WA_SESSION_KEY;
  if (!key || key.length < 32) return new Response(null, { status: 403 });
  const expected = createHmac("sha256", key).update(body).digest("hex"),
    sig = req.headers.get("x-wa-signature") || "";
  if (
    !/^[0-9a-f]{64}$/.test(sig) ||
    !timingSafeEqual(Buffer.from(expected), Buffer.from(sig))
  )
    return new Response(null, { status: 403 });
  await withPlatform(async (tx) => {
    const [n] = await tx
      .select()
      .from(notifications)
      .where(
        and(
          eq(notifications.id, JSON.parse(body).id),
          eq(notifications.type, "wa_logout_pending"),
        ),
      )
      .for("update");
    if (!n) return;
    const [owner] = await tx
      .select()
      .from(users)
      .where(
        and(
          eq(users.labId, n.labId),
          eq(users.labRole, "owner"),
          eq(users.active, true),
        ),
      )
      .limit(1);
    if (owner)
      await sendMail(
        {
          to: owner.email,
          content: {
            subject: "Reconnect your lab’s WhatsApp",
            heading: "WhatsApp disconnected",
            preheader: "Scan a new QR code to resume sending.",
            eyebrow: "Report delivery",
            body: "Your lab phone was signed out. Open WhatsApp settings and scan the new QR code to reconnect.",
            action: {
              label: "Connect WhatsApp",
              href: new URL(
                "/settings/whatsapp",
                process.env.APP_URL || marketingConfig.appUrl,
              ).href,
            },
          },
        },
        tx,
      );
    await tx
      .update(notifications)
      .set({ type: "wa_logged_out" })
      .where(eq(notifications.id, n.id));
  });
  return new Response("OK");
}
