import { hasPlatformPermission } from "@/lib/platform-permissions";
import { requiresPasswordChange } from "@/server/auth/session";
import { assertCanCreate, convertTrial, expireTrial } from "../trials";
import { randomUUID } from "node:crypto";
import { and, eq, gte, like, sql } from "drizzle-orm";
import {
  auditLog,
  counters,
  platformSettings,
  invoices,
  labs,
  resellers,
  resellerMonths,
  users,
  walletLedger,
  wallets,
} from "../db/schema";
import type { Tx } from "../db/client";
import { PublicError } from "../http-error";
import { reportMonth, slabForReport } from "@/lib/pricing";
import { getPricingSlabs, resellerBillingScope } from "./pricing";
import { AuthError } from "../auth/permissions";

import { creditGst, paymentModes, resellerCreditMessage } from "@/lib/credit";
type OwnerType = "lab" | "reseller";
type Wallet = typeof wallets.$inferSelect;
export class InsufficientBalanceError extends PublicError {
  constructor(message = "Recharge your wallet to continue") {
    super(message, 409);
    this.name = "InsufficientBalanceError";
  }
}
export class ResellerFundingError extends InsufficientBalanceError {
  constructor(
    readonly recipient: string,
    readonly lab: { name: string; customerCode: string },
    readonly balancePaise: bigint,
    readonly buyPaise: bigint,
  ) {
    super(
      "Your reseller has insufficient credit for this report. Contact your reseller.",
    );
  }
}
function positive(value: bigint) {
  if (typeof value !== "bigint" || value <= 0n)
    throw new PublicError("Enter an amount greater than zero");
}
function reasonText(reason: string) {
  const text = reason.trim();
  if (!text || text.length > 1000)
    throw new PublicError("Give a reason of up to 1000 characters");
  return text;
}
async function priorMovement(tx: Tx, walletId: string, ref: string) {
  const [row] = await tx
    .select()
    .from(walletLedger)
    .where(and(eq(walletLedger.walletId, walletId), eq(walletLedger.ref, ref)));
  return row;
}
function requestRef(operation: string, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id))
    throw new PublicError("Invalid wallet request");
  return operation + ":" + id;
}
function countValue(value: number) {
  if (!Number.isSafeInteger(value) || value < 0)
    throw new PublicError("Invalid test count");
}
async function lockWallet(
  tx: Tx,
  ownerType: OwnerType,
  ownerId: string,
): Promise<Wallet> {
  const [wallet] = await tx
    .select()
    .from(wallets)
    .where(and(eq(wallets.ownerType, ownerType), eq(wallets.ownerId, ownerId)))
    .limit(1)
    .for("update");
  if (!wallet) throw new PublicError("Wallet is unavailable", 404);
  return wallet;
}
async function movement(
  tx: Tx,
  wallet: Wallet,
  amountPaise: bigint,
  type: string,
  userId: string,
  reason: string,
  ref: string | null,
  gstPaise = 0n,
  report?: {
    reportRatePaise: bigint;
    reportNumber: number;
    pricingMonth: string;
    resellerId?: string;
    marginPaise?: bigint;
  },
  trialSourcePaise = 0n,
  payment?: { paymentMode: string | null; paymentReference: string | null },
  allowOverdraft = false,
) {
  const trialUsed =
    amountPaise < 0n
      ? wallet.trialCreditRemainingPaise < -amountPaise
        ? wallet.trialCreditRemainingPaise
        : -amountPaise
      : 0n;
  const [updated] = await tx
    .update(wallets)
    .set({
      balancePaise: sql`${wallets.balancePaise} + ${amountPaise}`,
      trialCreditRemainingPaise: sql`${wallets.trialCreditRemainingPaise} - ${trialUsed}`,
    })
    .where(
      and(
        eq(wallets.id, wallet.id),
        amountPaise < 0n && !allowOverdraft
          ? gte(wallets.balancePaise, -amountPaise)
          : undefined,
      ),
    )
    .returning();
  if (!updated) throw new InsufficientBalanceError();
  const [row] = await tx
    .insert(walletLedger)
    .values({
      walletId: wallet.id,
      labId: wallet.labId,
      type,
      amountPaise,
      gstPaise,
      trialAmountPaise: trialUsed + trialSourcePaise,
      ...report,
      ...payment,
      ref,
      reason: reasonText(reason),
      userId,
    })
    .returning();
  await tx.insert(auditLog).values({
    labId: wallet.labId,
    userId,
    action: `wallet.${type}`,
    entityId: row.id,
    details: {
      amountPaise: String(amountPaise),
      gstPaise: String(gstPaise),
      reason,
      ref,
    },
  });
  return row;
}

/** Only authorized platform callers may credit paid top-ups. GST is recorded, never credited. */
export async function topUp(
  tx: Tx,
  ownerType: OwnerType,
  ownerId: string,
  amountPaise: bigint,
  opts: {
    userId: string;
    gstPaise: bigint;
    reason: string;
    mode?: string;
    reference?: string;
    requestId?: string;
  },
) {
  positive(amountPaise);
  const [actor] = await tx
    .select()
    .from(users)
    .where(eq(users.id, opts.userId))
    .limit(1);
  const [settings] =
    actor?.platformRole === "admin"
      ? await tx
          .select({ enabled: platformSettings.adminCredit })
          .from(platformSettings)
          .where(eq(platformSettings.id, 1))
          .for("share")
      : [];
  if (
    !actor?.active ||
    (await requiresPasswordChange(tx, actor)) ||
    !hasPlatformPermission(actor, "wallets.add-credit")
  )
    throw new AuthError();
  const wallet = await lockWallet(tx, ownerType, ownerId);
  if (ownerType === "lab") {
    const [lab] = await tx
      .select({ resellerId: labs.resellerId })
      .from(labs)
      .where(eq(labs.id, ownerId))
      .for("update");
    if (!lab) throw new PublicError("Lab not found", 404);
    if (lab.resellerId) {
      const [partner] = await tx
        .select()
        .from(resellers)
        .where(eq(resellers.id, lab.resellerId));
      throw new AuthError(
        resellerCreditMessage(partner.name, partner.resellerCode),
      );
    }
  }
  if (actor.platformRole === "admin" && settings?.enabled === false)
    throw new AuthError();
  const mode = opts.mode ?? null;
  const note = opts.reason.trim() || mode || "Wallet credit";
  if (mode !== null && !paymentModes.some((value) => value === mode))
    throw new PublicError("Choose a listed payment mode");
  const reference = opts.reference?.trim() || null;
  if (reference && reference.length > 200)
    throw new PublicError("Reference must fit within 200 characters");
  const expectedGst = creditGst(amountPaise, mode ?? "");
  if (opts.gstPaise !== expectedGst)
    throw new PublicError("GST must be 18% of the top-up amount");
  let ref: string | null = null;
  if (opts.requestId !== undefined) {
    ref = requestRef("top-up", opts.requestId);
    const existing = await priorMovement(tx, wallet.id, ref);
    if (existing) {
      if (
        existing.amountPaise !== amountPaise ||
        existing.userId !== opts.userId ||
        existing.paymentMode !== mode ||
        existing.reason !== note ||
        existing.paymentReference !== reference
      )
        throw new PublicError(
          "This payment request has already been used",
          409,
        );
      return existing;
    }
  }
  if (ownerType === "lab") await expireTrial(tx, ownerId);
  const credited = await movement(
    tx,
    await lockWallet(tx, ownerType, ownerId),
    amountPaise,
    "credit",
    opts.userId,
    note,
    ref,
    opts.gstPaise,
    undefined,
    0n,
    { paymentMode: mode, paymentReference: reference },
  );
  if (ownerType === "lab" && mode !== "Free credit")
    await convertTrial(tx, ownerId, opts.userId);
  return credited;
}

/** Balance corrections require an explicit permission and a reason. */
export async function adjust(
  tx: Tx,
  ownerType: OwnerType,
  ownerId: string,
  signedPaise: bigint,
  userId: string,
  reason: string,
  requestId?: string,
) {
  const [actor] = await tx.select().from(users).where(eq(users.id, userId));
  if (
    !actor?.active ||
    (await requiresPasswordChange(tx, actor)) ||
    !hasPlatformPermission(actor, "wallets.adjust")
  )
    throw new AuthError();
  if (typeof signedPaise !== "bigint" || signedPaise === 0n)
    throw new PublicError("Enter a non-zero adjustment");
  if (ownerType === "lab") await expireTrial(tx, ownerId);
  const wallet = await lockWallet(tx, ownerType, ownerId);
  const ref =
    requestId === undefined ? null : requestRef("adjustment", requestId);
  const existing = ref ? await priorMovement(tx, wallet.id, ref) : undefined;
  if (existing) {
    if (
      existing.userId !== userId ||
      existing.amountPaise !== signedPaise ||
      existing.reason !== reason.trim()
    )
      throw new PublicError(
        "This adjustment request has already been used",
        409,
      );
    return existing;
  }
  return movement(tx, wallet, signedPaise, "adjustment", userId, reason, ref);
}

export async function transferResellerToLab(
  tx: Tx,
  resellerId: string,
  labId: string,
  amountPaise: bigint,
  userId: string,
  requestId?: string,
): Promise<void> {
  positive(amountPaise);
  const [actor] = await tx
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (
    !actor?.active ||
    (await requiresPasswordChange(tx, actor)) ||
    actor.platformRole !== "reseller" ||
    actor.resellerId !== resellerId
  )
    throw new AuthError();
  const [reseller] = await tx
    .select()
    .from(resellers)
    .where(eq(resellers.id, resellerId))
    .limit(1);
  if (!reseller || reseller.status !== "active")
    throw new AuthError("This reseller account is unavailable");
  const destination = await lockWallet(tx, "lab", labId);
  const [lab] = await tx
    .select()
    .from(labs)
    .where(eq(labs.id, labId))
    .limit(1)
    .for("update");
  if (
    !lab ||
    !["active", "trial", "trial_expired"].includes(lab.status) ||
    lab.resellerId !== resellerId
  )
    throw new AuthError("This laboratory does not belong to the reseller");
  const source = await lockWallet(tx, "reseller", resellerId);
  const ref = requestRef("transfer", requestId ?? randomUUID());
  if (requestId !== undefined && (await priorMovement(tx, source.id, ref))) {
    const credit = await priorMovement(tx, destination.id, ref);
    if (
      !credit ||
      credit.amountPaise !== amountPaise ||
      credit.userId !== userId
    )
      throw new PublicError("This transfer request has already been used", 409);
    return;
  }
  if (source.balancePaise < amountPaise)
    throw new InsufficientBalanceError(
      "Your reseller wallet has insufficient credit for this transfer",
    );
  await movement(
    tx,
    source,
    -amountPaise,
    "transfer",
    userId,
    "Transfer to laboratory",
    ref,
  );
  await expireTrial(tx, labId);
  await movement(
    tx,
    await lockWallet(tx, "lab", labId),
    amountPaise,
    "transfer",
    userId,
    "Transfer from reseller",
    ref,
  );
  await convertTrial(tx, labId, userId);
}

/** Authorised registration callers count each case once under its wallet lock, excluding free cases. */
export async function chargeTests(
  tx: Tx,
  labId: string,
  invoiceId: string,
  testCount: number,
  userId: string,
  eventRef = `${invoiceId}:charge:initial`,
): Promise<{ chargedPaise: bigint }> {
  countValue(testCount);
  if (!eventRef.startsWith(invoiceId + ":charge:") || eventRef.length > 200)
    throw new PublicError("Invalid charge reference");
  const wallet = await lockWallet(tx, "lab", labId);
  const [visible] = await tx
    .select({ id: labs.id })
    .from(labs)
    .where(eq(labs.id, labId));
  if (!visible) throw new PublicError("This laboratory is unavailable");
  const [lab] = await resellerBillingScope(tx, () =>
    tx.select().from(labs).where(eq(labs.id, visible.id)).for("update"),
  );
  if (!lab) throw new PublicError("This laboratory is unavailable");
  // Recheck after the shared wallet lock: expiry or conversion may have won it.
  assertCanCreate(lab);
  const [invoice] = await tx
    .select()
    .from(invoices)
    .where(and(eq(invoices.id, invoiceId), eq(invoices.labId, labId)))
    .limit(1);
  if (!invoice || invoice.status === "cancelled")
    throw new PublicError("This invoice cannot be charged");
  // Added tests and retries never create a second report charge, including legacy cases.
  if (
    eventRef !== invoiceId + ":charge:initial" ||
    invoice.billingModel === "legacy_test"
  )
    return { chargedPaise: 0n };
  if (invoice.reportBillingProcessed || invoice.pricingMonth)
    return { chargedPaise: invoice.reportChargePaise };
  if (invoice.totalPaise === 0n) {
    await tx
      .update(invoices)
      .set({ reportBillingProcessed: true })
      .where(eq(invoices.id, invoiceId));
    return { chargedPaise: 0n };
  }
  const pricingMonth = reportMonth();
  const key = "report-month:" + pricingMonth;
  const [counter] = await tx
    .insert(counters)
    .values({ labId, key, value: 1 })
    .onConflictDoUpdate({
      target: [counters.labId, counters.key],
      set: { value: sql`${counters.value} + 1` },
    })
    .returning();
  const reportNumber = counter.value;
  if (lab.resellerId) {
    const partnerId = lab.resellerId;
    await resellerBillingScope(tx, async () => {
      await tx
        .select({ id: platformSettings.id })
        .from(platformSettings)
        .where(eq(platformSettings.id, 1))
        .for("share");
      await tx
        .select({ id: resellers.id })
        .from(resellers)
        .where(eq(resellers.id, partnerId))
        .for("share");
    });
  }
  const slab = slabForReport(await getPricingSlabs(tx, labId), reportNumber);
  const chargedPaise = invoice.totalPaise === 0n ? 0n : BigInt(slab.ratePaise);
  if (wallet.balancePaise < chargedPaise) throw new InsufficientBalanceError();
  const partnerId = lab.resellerId;
  const margin = partnerId
    ? await resellerBillingScope(tx, async () => {
        const source = await lockWallet(tx, "reseller", partnerId);
        const [partner] = await tx
          .select()
          .from(resellers)
          .where(eq(resellers.id, partnerId))
          .for("share");
        const [counter] = await tx
          .insert(resellerMonths)
          .values({ resellerId: partnerId, month: pricingMonth, reports: 1 })
          .onConflictDoUpdate({
            target: [resellerMonths.resellerId, resellerMonths.month],
            set: { reports: sql`${resellerMonths.reports}+1` },
          })
          .returning();
        const number = counter.reports;
        const buy = BigInt(
          slabForReport(partner.buySlabs ?? (await getPricingSlabs(tx)), number)
            .ratePaise,
        );
        const [settings] = await tx
          .select({ negative: platformSettings.resellerNegative })
          .from(platformSettings)
          .where(eq(platformSettings.id, 1));
        if (source.balancePaise < buy && !settings?.negative)
          throw new ResellerFundingError(partner.email, { name: lab.name, customerCode: lab.customerCode }, source.balancePaise, buy);
        const earned = chargedPaise - buy;
        if (earned < 0n)
          throw new PublicError(
            "The lab selling rate is below the current reseller buy rate. Contact the reseller to update pricing.",
            409,
          );
        await movement(
          tx,
          source,
          -buy,
          "debit",
          userId,
          "Report purchase",
          eventRef,
          0n,
          {
            reportRatePaise: buy,
            reportNumber: number,
            pricingMonth,
            resellerId: partnerId,
            marginPaise: earned,
          },
          0n,
          undefined,
          settings?.negative,
        );
        return earned;
      })
    : undefined;
  await movement(
    tx,
    wallet,
    -chargedPaise,
    "debit",
    userId,
    "One patient case report",
    invoiceId + ":charge:initial",
    0n,
    {
      reportRatePaise: chargedPaise,
      reportNumber,
      pricingMonth,
      resellerId: partnerId ?? undefined,
      marginPaise: margin,
    },
  );
  await tx
    .update(invoices)
    .set({
      reportBillingProcessed: true,
      reportChargePaise: chargedPaise,
      pricingMonth,
      reportNumber,
    })
    .where(eq(invoices.id, invoiceId));
  return { chargedPaise };
}

/** Refund stored item charges, not today's rate. Caller locks collection state before calling. */
export async function refundAmount(
  tx: Tx,
  labId: string,
  invoiceId: string,
  amountPaise: bigint,
  userId: string,
  reason: string,
  eventRef = `${invoiceId}:refund:cancel`,
): Promise<{ refundedPaise: bigint }> {
  if (typeof amountPaise !== "bigint" || amountPaise < 0n)
    throw new PublicError("Invalid refund amount");
  if (!eventRef.startsWith(`${invoiceId}:refund:`) || eventRef.length > 200)
    throw new PublicError("Invalid refund reference");
  const wallet = await lockWallet(tx, "lab", labId);
  const [invoice] = await tx
    .select()
    .from(invoices)
    .where(and(eq(invoices.id, invoiceId), eq(invoices.labId, labId)));
  if (!invoice) throw new PublicError("Invoice not found", 404);
  if (
    invoice.billingModel === "report" &&
    amountPaise > 0n &&
    amountPaise !== invoice.reportChargePaise
  )
    throw new PublicError("Only the full stored report charge can be refunded");
  const [existing] = await tx
    .select()
    .from(walletLedger)
    .where(
      and(eq(walletLedger.walletId, wallet.id), eq(walletLedger.ref, eventRef)),
    )
    .limit(1);
  if (existing)
    return {
      refundedPaise: existing.type === "refund" ? existing.amountPaise : 0n,
    };
  const entries = await tx
    .select()
    .from(walletLedger)
    .where(
      and(
        eq(walletLedger.walletId, wallet.id),
        like(walletLedger.ref, `${invoiceId}:%`),
      ),
    );
  const charged = entries
    .filter(
      (entry) =>
        entry.type === "debit" && entry.ref?.startsWith(`${invoiceId}:charge:`),
    )
    .reduce((sum, entry) => sum - entry.amountPaise, 0n);
  const refunded = entries
    .filter((entry) => entry.type === "refund")
    .reduce((sum, entry) => sum + entry.amountPaise, 0n);
  if (amountPaise > charged - refunded)
    throw new PublicError("Refund exceeds the original charge");
  const trialFunded =
    entries
      .filter((e) => e.type === "debit")
      .reduce((n, e) => n + e.trialAmountPaise, 0n) -
    entries
      .filter((e) => e.type === "refund")
      .reduce((n, e) => n + e.trialAmountPaise, 0n);
  const original = entries.find((e) => e.type === "debit" && e.resellerId);
  if (amountPaise > 0n && original?.resellerId && original.pricingMonth) {
    const partnerId = original.resellerId;
    await resellerBillingScope(tx, async () => {
      const source = await lockWallet(tx, "reseller", partnerId);
      const buy = await priorMovement(
        tx,
        source.id,
        invoiceId + ":charge:initial",
      );
      if (buy && !(await priorMovement(tx, source.id, eventRef))) {
        await movement(
          tx,
          source,
          -buy.amountPaise,
          "refund",
          userId,
          reason,
          eventRef,
          0n,
          {
            reportRatePaise: buy.reportRatePaise!,
            reportNumber: buy.reportNumber!,
            pricingMonth: buy.pricingMonth!,
            resellerId: partnerId,
            marginPaise: -(buy.marginPaise ?? 0n),
          },
        );
      }
    });
  }
  const restore = trialFunded < amountPaise ? trialFunded : amountPaise;
  await movement(
    tx,
    wallet,
    amountPaise,
    amountPaise > 0n ? "refund" : "adjustment",
    userId,
    reason,
    eventRef,
    0n,
    original?.pricingMonth && amountPaise > 0n
      ? {
          reportRatePaise: original.reportRatePaise!,
          reportNumber: original.reportNumber!,
          pricingMonth: original.pricingMonth,
          resellerId: original.resellerId!,
          marginPaise: -(original.marginPaise ?? 0n),
        }
      : undefined,
    restore,
  );

  const [lab] = await tx.select().from(labs).where(eq(labs.id, labId));
  if (lab && lab.trialEndsAt && restore > 0n) {
    if (lab.trialEndsAt <= new Date()) {
      await tx
        .update(wallets)
        .set({ balancePaise: sql`${wallets.balancePaise} - ${restore}` })
        .where(eq(wallets.id, wallet.id));
      await tx.insert(walletLedger).values({
        walletId: wallet.id,
        labId,
        userId,
        type: "trial_credit_expired",
        amountPaise: -restore,
        trialAmountPaise: restore,
        reason: "Refunded trial credit expired",
        ref: eventRef + ":trial-expired",
      });
    } else
      await tx
        .update(wallets)
        .set({
          trialCreditRemainingPaise: sql`${wallets.trialCreditRemainingPaise} + ${restore}`,
        })
        .where(eq(wallets.id, wallet.id));
  }
  return { refundedPaise: amountPaise };
}

/** Partial test cancellation leaves one case and never refunds its wallet charge. */
export async function refundTests(
  tx: Tx,
  labId: string,
  invoiceId: string,
  testCount: number,
  _userId: string,
  _reason: string,
): Promise<{ refundedPaise: bigint }> {
  countValue(testCount);
  const [invoice] = await tx
    .select()
    .from(invoices)
    .where(and(eq(invoices.id, invoiceId), eq(invoices.labId, labId)));
  if (!invoice) throw new PublicError("Invoice not found", 404);
  return { refundedPaise: 0n };
}
