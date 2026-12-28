import { getMsgConfig, sendWhatsAppCode } from "../whatsapp/msg91";
import { PublicError } from "@/server/http-error";
import { emails } from "@/server/email/templates";
import { randomInt, timingSafeEqual } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { loginCodes } from "../db/schema";
import { withPlatform } from "../db/tenant";
import { tokenDigest } from "./crypto";
import { findActiveUser, normalizeIdentifier } from "./identity";
import { recipientCode, sendMail } from "./mailer";
import {
  consumeRateLimit,
  isLoginAllowed,
  mayRevealUnknown,
  finishLoginAttempt,
} from "./rate-limit";
import { signInUser } from "./session";

// Also the answer for unknown accounts once an address has asked for too many of them.
export const LOGIN_CODE_RESPONSE = {
  maskedEmail: "your registered email",
} as const;
export async function requestLoginCode(
  identifier: string,
  ip = "unknown",
  channel: "email" | "whatsapp" = "email",
): Promise<{ maskedEmail: string }> {
  const normalized = normalizeIdentifier(identifier);
  // Status 422 is shown under the email or mobile field.
  if (!normalized)
    throw new PublicError(
      "Enter a valid email address or 10-digit mobile number.",
      422,
    );
  if (!(await consumeRateLimit("code-request", ip, normalized)))
    throw new PublicError(
      "Too many code requests. Please try again in 15 minutes.",
      429,
    );
  const mobile =
    channel === "whatsapp" && !normalized.includes("@")
      ? normalized
      : null;
  const cfg = mobile ? await getMsgConfig() : null;
  if (channel === "whatsapp" && !cfg) return { ...LOGIN_CODE_RESPONSE };
  const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
  const recipient = await withPlatform(async (tx) => {
    const user = await findActiveUser(tx, identifier);
    if (!user) return null;
    // Platform staff never get codes by WhatsApp; the answer does not say so.
    if (
      mobile &&
      !user.labId &&
      !(user.platformRole === "reseller" && user.resellerId)
    )
      return "not-by-whatsapp" as const;
    // Serialize issuance for aliases of the same account; only the latest code remains valid.
    await tx.execute(
      sql`select id from users where id = ${user.id} for update`,
    );
    await tx
      .update(loginCodes)
      .set({ consumed: true })
      .where(eq(loginCodes.userId, user.id));
    await tx.insert(loginCodes).values({
      userId: user.id,
      identifier: user.email,
      digest: tokenDigest(`${user.id}:${code}`),
      expiresAt: new Date(Date.now() + 10 * 60_000),
    });
    return {
      email: user.email,
      accountCode: await recipientCode(tx, user.email),
    };
  });
  if (!recipient) {
    if (await mayRevealUnknown(ip))
      throw new PublicError(
        `This ${normalized.includes("@") ? "email address" : "mobile number"} is not registered with us.`,
        422,
      );
    return { ...LOGIN_CODE_RESPONSE };
  }
  if (recipient === "not-by-whatsapp") return { ...LOGIN_CODE_RESPONSE };
  if (mobile && cfg) {
    void sendWhatsAppCode(cfg, mobile, code).catch(() =>
      console.error("WhatsApp login code delivery failed"),
    );
  } else {
    // SMTP delivery must not add account-dependent latency to this response.
    void sendMail(
      {
        to: recipient.email,
        content: emails.signIn(code),
      },
      undefined,
      recipient.accountCode,
    ).catch(() => console.error("Login-code email delivery failed"));
  }
  return { ...LOGIN_CODE_RESPONSE };
}

export async function verifyLoginCode(
  identifier: string,
  code: string,
  ip = "unknown",
): Promise<boolean> {
  const normalized = normalizeIdentifier(identifier);
  const key = normalized ?? identifier.slice(0, 254).toLowerCase();
  if (!(await isLoginAllowed(ip, key))) return false;
  const userId = await withPlatform(async (tx) => {
    const user = await findActiveUser(tx, identifier);
    if (!user) return null;
    const [record] = await tx
      .select()
      .from(loginCodes)
      .where(
        and(eq(loginCodes.userId, user.id), eq(loginCodes.consumed, false)),
      )
      .orderBy(desc(loginCodes.createdAt))
      .limit(1)
      .for("update");
    if (!record || record.expiresAt <= new Date() || record.attempts >= 5)
      return null;
    const digest = tokenDigest(`${user.id}:${code}`);
    const valid =
      /^\d{6}$/.test(code) &&
      timingSafeEqual(Buffer.from(record.digest), Buffer.from(digest));
    await tx
      .update(loginCodes)
      .set({
        attempts: record.attempts + 1,
        consumed: valid || record.attempts + 1 >= 5,
      })
      .where(eq(loginCodes.id, record.id));
    return valid ? user.id : null;
  });
  if (!(await finishLoginAttempt(ip, key, !!userId)) || !userId) return false;
  await signInUser(userId);
  return true;
}
