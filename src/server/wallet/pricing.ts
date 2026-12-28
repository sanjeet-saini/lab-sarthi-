import { and, eq, isNull, or, sql } from "drizzle-orm";
import { counters, pricingSlabs, labs, resellers } from "../db/schema";
import type { Tx } from "../db/client";
import {
  reportMonth,
  slabForReport,
  validateSlabs,
  type PricingSlab,
} from "@/lib/pricing";

export async function getPricingSlabs(
  tx: Tx,
  labId?: string,
): Promise<PricingSlab[]> {
  const rows = await tx
    .select()
    .from(pricingSlabs)
    .where(
      labId
        ? or(isNull(pricingSlabs.labId), eq(pricingSlabs.labId, labId))
        : isNull(pricingSlabs.labId),
    )
    .orderBy(pricingSlabs.from);
  const override = labId ? rows.filter((s) => s.labId === labId) : [];
  if (labId && !override.length) {
    const [lab] = await tx
      .select({ partner: labs.resellerId })
      .from(labs)
      .where(eq(labs.id, labId));
    if (lab?.partner) {
      const plan = await resellerBillingScope(tx, async () => {
        const [partner] = await tx
          .select({ sell: resellers.sellSlabs, buy: resellers.buySlabs })
          .from(resellers)
          .where(eq(resellers.id, lab.partner!));
        return partner?.sell ?? partner?.buy;
      });
      if (plan) return validateSlabs(plan);
    }
  }
  return validateSlabs(
    override.length ? override : rows.filter((s) => s.labId === null),
  );
}

export async function getMonthlyPricing(tx: Tx, labId: string) {
  const month = reportMonth();
  const [counter] = await tx
    .select()
    .from(counters)
    .where(
      and(eq(counters.labId, labId), eq(counters.key, `report-month:${month}`)),
    );
  const count = counter?.value ?? 0;
  const slabs = await getPricingSlabs(tx, labId);
  const current = slabForReport(slabs, count + 1);
  return {
    month,
    count,
    slabs,
    current,
    nextThreshold: current.to === null ? null : current.to + 1,
  };
}

/** Caller must first resolve the reseller from a tenant-visible lab or immutable charge. */
export async function resellerBillingScope<T>(
  tx: Tx,
  operation: () => Promise<T>,
) {
  const [scope] = await tx
    .select({ value: sql<string>`current_setting('app.platform',true)` })
    .from(sql`(select 1) as scope`);
  await tx.execute(sql`select set_config('app.platform','on',true)`);
  try {
    return await operation();
  } finally {
    await tx.execute(
      sql`select set_config('app.platform',${scope.value || "off"},true)`,
    );
  }
}
