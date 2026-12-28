import { emails } from "@/server/email/templates";
import { and, eq, gt, inArray, isNotNull, or, sql } from "drizzle-orm";
import { randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import {
  auditLog,
  enquiries,
  labs,
  labSettings,
  platformSettings,
  signupRequests,
  trialClaims,
  trialReminders,
  users,
  walletLedger,
  wallets,
  type Lab,
} from "./db/schema";
import { withPlatform, type Tx } from "./db/tenant";
import { tokenDigest } from "./auth/crypto";
import { consumeRateLimit } from "./auth/rate-limit";
import { sendMail } from "./auth/mailer";
import { normalizeIndianMobile } from "@/lib/phone";
import { PublicError } from "./http-error";
import { seedLabTests } from "./catalog/seed";
import { platformActor } from "./platform/labs";
import { notifyLead } from "./marketing";

const DAY = 86_400_000;
export const TRIAL_ENDED =
  "Your trial has ended. Recharge your wallet to continue.";
export const accessibleLab = (lab: Pick<Lab, "status">) =>
  ["active", "trial", "trial_expired"].includes(lab.status);
export function trialDaysLeft(lab: Pick<Lab, "trialEndsAt">, now = new Date()) {
  return Math.max(
    0,
    Math.ceil(
      ((lab.trialEndsAt?.getTime() ?? now.getTime()) - now.getTime()) / DAY,
    ),
  );
}
export function assertCanCreate(
  lab: Pick<Lab, "status" | "trialEndsAt">,
  now = new Date(),
) {
  if (
    lab.status === "trial_expired" ||
    (lab.status === "trial" && (!lab.trialEndsAt || lab.trialEndsAt <= now))
  )
    throw new PublicError(TRIAL_ENDED, 409);
  if (!["active", "trial"].includes(lab.status))
    throw new PublicError("This laboratory is unavailable", 403);
}
// Wallet first, then lab: the same order as a paid top-up. The balance and status
// transition commit together and a second request cannot lapse credit twice.
export async function expireTrial(tx: Tx, labId: string, now = new Date()) {
  const [observed] = await tx
    .select()
    .from(labs)
    .where(eq(labs.id, labId))
    .limit(1);
  if (
    !observed ||
    !["trial", "trial_expired", "active"].includes(observed.status) ||
    !observed.trialEndsAt ||
    observed.trialEndsAt > now
  )
    return observed;
  const [wallet] = await tx
    .select()
    .from(wallets)
    .where(and(eq(wallets.ownerType, "lab"), eq(wallets.ownerId, labId)))
    .for("update");
  const [lab] = await tx
    .select()
    .from(labs)
    .where(eq(labs.id, labId))
    .for("update");
  if (
    !lab ||
    !wallet ||
    !["trial", "trial_expired", "active"].includes(lab.status) ||
    !lab.trialEndsAt ||
    lab.trialEndsAt > now
  )
    return lab;
  const [owner] = await tx
    .select()
    .from(users)
    .where(and(eq(users.labId, labId), eq(users.labRole, "owner")))
    .limit(1);
  if (!owner) throw new Error("Trial owner is missing");
  const remaining =
    wallet.trialCreditRemainingPaise < wallet.balancePaise
      ? wallet.trialCreditRemainingPaise
      : wallet.balancePaise;
  if (remaining > 0n) {
    await tx
      .update(wallets)
      .set({
        balancePaise: wallet.balancePaise - remaining,
        trialCreditRemainingPaise: 0n,
      })
      .where(eq(wallets.id, wallet.id));
    await tx.insert(walletLedger).values({
      walletId: wallet.id,
      labId,
      type: "trial_credit_expired",
      amountPaise: -remaining,
      trialAmountPaise: remaining,
      userId: owner.id,
      reason: "Unused free trial credit expired",
      ref: `trial-expiry:${randomUUID()}`,
    });
  }
  const expireAccount = lab.status === "trial" && !lab.paidTopUpAt;
  if (expireAccount) {
    await tx
      .update(labs)
      .set({ status: "trial_expired" })
      .where(eq(labs.id, labId));
    await tx.insert(auditLog).values({
      labId,
      userId: owner.id,
      action: "trial.expired",
      entityId: labId,
      details: { automated: true, expiredCreditPaise: String(remaining) },
    });
  }
  return expireAccount ? { ...lab, status: "trial_expired" } : lab;
}
export async function maintainTrial(labId: string, now = new Date()) {
  return withPlatform((tx) => expireTrial(tx, labId, now));
}
export async function convertTrial(tx: Tx, labId: string, userId: string) {
  const [lab] = await tx
    .select()
    .from(labs)
    .where(eq(labs.id, labId))
    .for("update");
  if (!lab || !["trial", "trial_expired"].includes(lab.status)) return;
  await tx
    .update(labs)
    .set({ status: "active", paidTopUpAt: new Date() })
    .where(eq(labs.id, labId));
  // Trial funding keeps its original expiry; paid funding never expires.
  await tx
    .insert(auditLog)
    .values({ labId, userId, action: "trial.converted", entityId: labId });
}
export async function extendTrial(userId: string, labId: string, days: number) {
  if (!Number.isInteger(days) || days < 1 || days > 365)
    throw new PublicError("Enter 1 to 365 additional days");
  return withPlatform(async (tx) => {
    await platformActor(tx, userId, undefined,"labs.suspend");
    await expireTrial(tx, labId);
    const [lab] = await tx
      .select()
      .from(labs)
      .where(eq(labs.id, labId))
      .for("update");
    if (
      !lab ||
      !["trial", "trial_expired"].includes(lab.status) ||
      lab.paidTopUpAt
    )
      throw new PublicError("Choose a trial laboratory");
    const end = new Date(
      Math.max(Date.now(), lab.trialEndsAt?.getTime() ?? 0) + days * DAY,
    );
    await tx
      .update(labs)
      .set({ status: "trial", trialEndsAt: end })
      .where(eq(labs.id, labId));
    await tx.insert(auditLog).values({
      labId,
      userId,
      action: "trial.extended",
      entityId: labId,
      details: {
        days,
        previousEnd: lab.trialEndsAt?.toISOString(),
        newEnd: end.toISOString(),
      },
    });
    return { trialEndsAt: end };
  });
}
function name(value: unknown) {
  const text =
    typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
  if (text.length < 2 || text.length > 160)
    throw new PublicError("Check your name, lab name and city");
  return text;
}
async function duplicate(tx: Tx, email: string, phone: string, labKey: string) {
  const existing = await tx
    .select()
    .from(trialClaims)
    .where(
      or(
        eq(trialClaims.email, email),
        eq(trialClaims.phone, phone),
        eq(trialClaims.labKey, labKey),
      ),
    )
    .limit(1);
  const account = await tx
    .select()
    .from(users)
    .where(or(sql`lower(${users.email})=${email}`, eq(users.phone, phone)))
    .limit(1);
  const established = await tx
    .select({ id: labs.id })
    .from(labs)
    .where(
      sql`lower(regexp_replace(trim(${labs.name}), '[[:space:]]+', ' ', 'g')) || '|' || lower(regexp_replace(trim(${labs.city}), '[[:space:]]+', ' ', 'g')) = ${labKey}`,
    )
    .limit(1);
  if (existing.length || account.length || established.length)
    throw new PublicError(
      "A trial or account already exists for these details. Please sign in or contact us.",
      409,
    );
}
export async function requestTrial(input: Record<string, unknown>, ip: string) {
  if (input.website) return { requestId: randomUUID() };
  const ownerName = name(input.name),
    labName = name(input.labName),
    city = name(input.city);
  const email = String(input.email ?? "")
      .trim()
      .toLowerCase(),
    phone = normalizeIndianMobile(String(input.phone ?? ""));
  if (
    !phone ||
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    input.acceptTerms !== true
  )
    throw new PublicError(
      "Enter a valid email and Indian mobile number, and accept the Terms",
    );
  if (!(await consumeRateLimit("trial-signup", ip, email)))
    throw new PublicError("Too many requests. Please try later", 429);
  const labKey = `${labName.toLowerCase()}|${city.toLowerCase()}`;
  const requestId = randomUUID(),
    code = randomInt(0, 1_000_000).toString().padStart(6, "0");
  await withPlatform(async (tx) => {
    await duplicate(tx, email, phone, labKey);
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${"signup:" + email}))`,
    );
    await tx
      .update(signupRequests)
      .set({ consumed: true })
      .where(eq(signupRequests.email, email));
    await tx.insert(signupRequests).values({
      id: requestId,
      name: ownerName,
      labName,
      city,
      email,
      phone,
      labKey,
      digest: tokenDigest(`${requestId}:${code}`),
      expiresAt: new Date(Date.now() + 10 * 60_000),
    });
  });
  await sendMail({
    to: email,
    content: emails.trialVerification(code),
  });
  return { requestId };
}
export async function verifyTrial(
  requestId: string,
  code: string,
  ip: string,
  password?: string,
) {
  if (
    !/^[\da-f-]{36}$/i.test(requestId) ||
    !(await consumeRateLimit("trial-verify", ip, requestId))
  )
    throw new PublicError("Check your verification code", 429);
  let passwordHash: string | undefined;
  if (password) {
    const { hashPassword } = await import("./auth/password");
    passwordHash = await hashPassword(password);
  }
  const result = await withPlatform(async (tx) => {
    const [r] = await tx
      .select()
      .from(signupRequests)
      .where(eq(signupRequests.id, requestId))
      .for("update");
    if (!r || r.consumed || r.expiresAt <= new Date() || r.attempts >= 5)
      return null;
    const valid =
      /^\d{6}$/.test(code) &&
      timingSafeEqual(
        Buffer.from(r.digest),
        Buffer.from(tokenDigest(`${r.id}:${code}`)),
      );
    await tx
      .update(signupRequests)
      .set({ attempts: r.attempts + 1, consumed: valid || r.attempts + 1 >= 5 })
      .where(eq(signupRequests.id, r.id));
    if (!valid) return null;
    // Sorted identity locks prevent two verified requests claiming overlapping identities.
    for (const key of [r.email, r.phone, r.labKey].sort())
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext(${"trial:" + key}))`,
      );
    await duplicate(tx, r.email, r.phone, r.labKey);
    const now = new Date(),
      end = new Date(now.getTime() + 7 * DAY);
    const [lab] = await tx
      .insert(labs)
      .values({
        name: r.labName,
        city: r.city,
        status: "trial",
        trialStartedAt: now,
        trialEndsAt: end,
      })
      .returning();
    await tx.insert(trialClaims).values({
      labId: lab.id,
      email: r.email,
      phone: r.phone,
      labKey: r.labKey,
    });
    const [owner] = await tx
      .insert(users)
      .values({
        name: r.name,
        email: r.email,
        phone: r.phone,
        labId: lab.id,
        labRole: "owner",
        passwordHash,
      })
      .returning();
    const [settings] = await tx
      .select()
      .from(platformSettings)
      .where(eq(platformSettings.id, 1));
    const credit = settings?.trialCreditPaise ?? 10000n;
    const [wallet] = await tx
      .insert(wallets)
      .values({
        ownerType: "lab",
        ownerId: lab.id,
        labId: lab.id,
        balancePaise: credit,
        trialCreditRemainingPaise: credit,
      })
      .returning();
    await tx.insert(walletLedger).values({
      walletId: wallet.id,
      labId: lab.id,
      userId: owner.id,
      type: "trial_credit",
      amountPaise: credit,
      trialAmountPaise: credit,
      reason: "Seven-day free trial starting credit",
      ref: `trial:${lab.id}`,
    });
    await tx.insert(labSettings).values({
      labId: lab.id,
      email: r.email,
      phone: r.phone,
      address: r.city,
    });
    await seedLabTests(tx, lab.id);
    const [lead] = await tx
      .insert(enquiries)
      .values({
        name: r.name,
        labName: r.labName,
        city: r.city,
        email: r.email,
        phone: r.phone,
        kind: "trial_signup",
        message: "Verified seven-day trial signup",
      })
      .returning();
    await tx.insert(auditLog).values({
      labId: lab.id,
      userId: owner.id,
      action: "trial.created",
      entityId: lab.id,
      details: {
        termsAcceptedAt: now.toISOString(),
        trialEndsAt: end.toISOString(),
        creditPaise: String(credit),
      },
    });
    return { lab, user: owner, lead };
  });
  if (!result) throw new PublicError("Invalid or expired verification code");
  await sendMail({ to: result.user.email, content: emails.welcome(result.lab.name) }, undefined,
    "Customer ID: " + result.lab.customerCode).catch(() => console.error("Trial welcome email delivery failed"));
  await notifyLead(result.lead);
  return result;
}
export async function runTrialMaintenance(now = new Date()) {
  const candidates = await withPlatform((tx) =>
    tx
      .select({ id: labs.id })
      .from(labs)
      .innerJoin(wallets, eq(wallets.labId, labs.id))
      .where(
        and(
          isNotNull(labs.trialEndsAt),
          inArray(labs.status, ["trial", "trial_expired", "active"]),
          or(
            inArray(labs.status, ["trial", "trial_expired"]),
            gt(wallets.trialCreditRemainingPaise, 0n),
          ),
        ),
      ),
  );
  let reminders = 0;
  for (const { id } of candidates) {
    // Expiry persists even if email delivery fails.
    await maintainTrial(id, now);
    await withPlatform(async (tx) => {
      const [lab] = await tx
        .select()
        .from(labs)
        .where(eq(labs.id, id))
        .for("update");
      if (
        !lab?.trialEndsAt ||
        lab.paidTopUpAt ||
        !["trial", "trial_expired"].includes(lab.status)
      )
        return;
      const kind =
        now >= lab.trialEndsAt
          ? "expiry"
          : now.getTime() >=
              (lab.trialStartedAt?.getTime() ??
                lab.trialEndsAt.getTime() - 7 * DAY) +
                5 * DAY
            ? "day5"
            : null;
      if (!kind) return;
      const [sent] = await tx
        .select()
        .from(trialReminders)
        .where(
          and(eq(trialReminders.labId, id), eq(trialReminders.kind, kind)),
        );
      if (sent) return;
      const [owner] = await tx
        .select()
        .from(users)
        .where(and(eq(users.labId, id), eq(users.labRole, "owner")))
        .limit(1);
      if (!owner) return;
      try {
        await sendMail(
          {
            to: owner.email,
            content: kind === "day5" ? emails.trialReminder(trialDaysLeft(lab, now)) : emails.trialExpired(),
          },
          tx,
          "Customer ID: " + lab.customerCode,
        );
        await tx.insert(trialReminders).values({ labId: id, kind });
        reminders++;
      } catch {
        /* Retry failed delivery on the next scheduled run. */
      }
    });
  }
  return { checked: candidates.length, reminders };
}
