import { and, eq } from "drizzle-orm";
import {
  auditLog,
  cases,
  invoiceItems,
  invoices,
  reports,
  samples,
} from "../db/schema";
import { withLab } from "../db/tenant";
import { PublicError } from "../http-error";
import { refundAmount } from "../wallet/wallet";
import { authorizeLab } from "./context";

export async function cancelInvoice(
  labId: string,
  invoiceId: string,
  reason: string,
  userId: string,
) {
  const note = reason.trim();
  if (!note || note.length > 1000)
    throw new PublicError(
      "Give a cancellation reason of up to 1000 characters",
    );
  return withLab(labId, async (tx) => {
    await authorizeLab(tx, labId, userId, "invoices.manage");
    // Collection, review and every bill mutation use this invoice as their first lock.
    const [invoice] = await tx
      .select()
      .from(invoices)
      .where(and(eq(invoices.id, invoiceId), eq(invoices.labId, labId)))
      .limit(1)
      .for("update");
    if (!invoice) throw new PublicError("Invoice not found");
    if (invoice.status === "cancelled") return { refundedPaise: 0n };
    const [caseRow] = await tx
      .select()
      .from(cases)
      .where(eq(cases.invoiceId, invoiceId))
      .limit(1);
    if (!caseRow) throw new Error("Invoice is missing its case");
    const collected = await tx
      .select()
      .from(samples)
      .where(eq(samples.caseId, caseRow.id))
      .for("update");
    const items = await tx
      .select()
      .from(invoiceItems)
      .where(eq(invoiceItems.invoiceId, invoiceId))
      .for("update");
    const retained = collected.some(
      (sample) => sample.status === "collected" || sample.collectedAt !== null,
    );
    const refundable = retained
      ? []
      : items.filter((item) => !item.refunded && item.chargedPaise > 0n);
    const storedCharge =
      invoice.billingModel === "report"
        ? invoice.reportChargePaise
        : refundable.reduce((sum, item) => sum + item.chargedPaise, 0n);
    const amount = retained ? 0n : storedCharge;
    if (amount > 0n)
      await refundAmount(tx, labId, invoiceId, amount, userId, note);
    if (retained)
      await refundAmount(
        tx,
        labId,
        invoiceId,
        0n,
        userId,
        "no refund: sample collected",
        `${invoiceId}:refund:no-refund-collected`,
      );
    for (const item of items)
      await tx
        .update(invoiceItems)
        .set({
          cancelled: true,
          refunded:
            item.refunded ||
            (invoice.billingModel === "report" && amount > 0n) ||
            refundable.some((row) => row.id === item.id),
        })
        .where(eq(invoiceItems.id, item.id));
    await tx
      .update(invoices)
      .set({ status: "cancelled" })
      .where(eq(invoices.id, invoiceId));
    await tx
      .update(cases)
      .set({ stage: "cancelled" })
      .where(eq(cases.id, caseRow.id));
    await tx
      .update(reports)
      .set({ revoked: true })
      .where(eq(reports.caseId, caseRow.id));
    await tx
      .insert(auditLog)
      .values({
        labId,
        userId,
        action: "invoice.cancelled",
        entityId: invoiceId,
        details: {
          reason: note,
          refundedPaise: String(amount),
          retainedCollectedCharge: retained,
        },
      });
    return { refundedPaise: amount };
  });
}
