import { and, eq, sql } from "drizzle-orm";
import { counters, labs } from "../db/schema";
import type { Tx } from "../db/client";
import { PublicError } from "../http-error";

export function financialYear(date: Date): string {
  if (!Number.isFinite(date.getTime()))
    throw new PublicError("Invalid invoice date");
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "numeric",
  }).formatToParts(date);
  const year = Number(parts.find((part) => part.type === "year")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  const start = month < 4 ? year - 1 : year;
  return `${String(start).slice(-2)}-${String(start + 1).slice(-2)}`;
}

export async function nextInvoiceNumber(
  tx: Tx,
  labId: string,
  date: Date,
): Promise<string> {
  const [lab] = await tx.select().from(labs).where(eq(labs.id, labId)).limit(1);
  if (!lab) throw new PublicError("Laboratory not found");
  const fy = financialYear(date);
  // A legacy starting serial applies to the first financial year only.
  const firstEver = await tx
    .insert(counters)
    .values({ labId, key: "invoice:ever", value: 1 })
    .onConflictDoNothing()
    .returning();
  const [counter] = await tx
    .insert(counters)
    .values({
      labId,
      key: `invoice:${fy}`,
      value: firstEver.length ? lab.invoiceStart : 1,
    })
    .onConflictDoUpdate({
      target: [counters.labId, counters.key],
      set: { value: sql`${counters.value} + 1` },
    })
    .returning();
  if (!counter || counter.value > 999999)
    throw new PublicError("Invoice serial limit reached");
  return `${lab.invoicePrefix}/${fy}/${String(counter.value).padStart(6, "0")}`;
}
