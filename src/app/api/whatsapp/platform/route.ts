import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { randomInt } from "node:crypto";
import { z } from "zod";
import { requirePlatform } from "@/server/auth/session";
import { consumeRateLimit } from "@/server/auth/rate-limit";
import { encryptSecret } from "@/server/auth/crypto";
import { getMsgConfig, sendWhatsAppCode } from "@/server/whatsapp/msg91";
import { withPlatform } from "@/server/db/tenant";
import { platformSettings } from "@/server/db/schema";
import { assertSameOrigin, clientIp, fail } from "@/server/http";
import { PublicError } from "@/server/http-error";
import { normalizeIndianMobile } from "@/lib/phone";
export async function GET() {
  try {
    await requirePlatform(["super_admin"]);
    const c = await getMsgConfig();
    const [p] = await withPlatform((t) =>
      t
        .select({ fee: platformSettings.waFee })
        .from(platformSettings)
        .where(eq(platformSettings.id, 1)),
    );
    return Response.json({
      number: c?.number,
      name: c?.name,
      namespace: c?.namespace,
      language: c?.language,
      hint: c?.key.slice(-4),
      fee: p?.fee ?? 0,
    });
  } catch (e) {
    return fail(e);
  }
}
export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const { user } = await requirePlatform(["super_admin"]),
      b = await req.json(),
      previous = await getMsgConfig();
    if (b.action === "test") {
      const to = normalizeIndianMobile(user.phone ?? "");
      if (!previous || !to)
        throw new PublicError(
          "Save the settings and add your mobile number to your profile first.",
        );
      if (!(await consumeRateLimit("msg91-test", clientIp(req), user.id)))
        throw new PublicError("Please try again later.", 429);
      await sendWhatsAppCode(
        previous,
        to,
        randomInt(1000000).toString().padStart(6, "0"),
      );
      return Response.json({ ok: true });
    }
    const fee = z.number().int().min(0).max(100000).safeParse(b.fee);
    if (!fee.success) throw new PublicError("Enter a fee in whole paise.");
    const values: { waFee: number; msg91Whatsapp?: string } = {
      waFee: fee.data,
    };
    if (b.number || previous) {
      const number = normalizeIndianMobile(b.number ?? "");
      const cfg = z
        .object({
          key: z.string().min(6).max(500),
          name: z.string().regex(/^[a-z0-9_]+$/),
          language: z.string().regex(/^[a-z]{2}(_[A-Z]{2})?$/),
          namespace: z.string().min(1).max(200),
        })
        .safeParse({ ...b, key: b.key || previous?.key });
      if (!number || !cfg.success)
        throw new PublicError(
          "Check the Indian mobile, auth key, template, namespace and language.",
        );
      values.msg91Whatsapp = encryptSecret({ ...cfg.data, number });
    }
    await withPlatform((t) =>
      t
        .insert(platformSettings)
        .values({ id: 1, ...values })
        .onConflictDoUpdate({ target: platformSettings.id, set: values }),
    );
    return Response.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
