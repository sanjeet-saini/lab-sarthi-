export type PricingSlab = {
  name?: string;
  from: number;
  to: number | null;
  ratePaise: number;
};

export const DEFAULT_PRICING_SLABS: PricingSlab[] = [
  { name: "Starter", from: 1, to: 500, ratePaise: 100 },
  { name: "Growth", from: 501, to: 2000, ratePaise: 75 },
  { name: "Pro", from: 2001, to: null, ratePaise: 50 },
];
export const DEFAULT_TRIAL_CREDIT_PAISE = 10000;

export function validateSlabs(value: unknown): PricingSlab[] {
  if (!Array.isArray(value) || value.length < 1)
    throw new Error("Enter at least one pricing slab");
  let next = 1;
  return value.map((slab, index) => {
    if (
      !slab ||
      !Number.isSafeInteger(slab.from) ||
      slab.from !== next ||
      slab.from > 2147483647 ||
      !Number.isSafeInteger(slab.ratePaise) ||
      slab.ratePaise < 0 ||
      slab.ratePaise > 2147483647 ||
      (index === value.length - 1
        ? slab.to !== null
        : !Number.isSafeInteger(slab.to) ||
          slab.to < slab.from ||
          slab.to >= 2147483647)
    )
      throw new Error(
        "Slabs must start at 1, be ascending and contiguous, have non-negative integer paise rates, and end with an open-ended slab",
      );
    next = slab.to === null ? 0 : slab.to + 1;
    if (slab.name !== undefined && typeof slab.name !== "string")
      throw new Error("Enter a valid plan name");
    const name = slab.name === undefined ? "Custom" : slab.name.trim();
    if (!name || name.length > 80)
      throw new Error("Enter a plan name of up to 80 characters");
    return { name, from: slab.from, to: slab.to, ratePaise: slab.ratePaise };
  });
}

export function slabForReport(
  slabs: PricingSlab[],
  report: number,
): PricingSlab {
  if (!Number.isSafeInteger(report) || report < 1)
    throw new Error("Invalid report number");
  const slab = slabs.find(
    (s) => report >= s.from && (s.to === null || report <= s.to),
  );
  if (!slab) throw new Error("Pricing is unavailable");
  return slab;
}

export function monthlyCostPaise(
  reports: number,
  slabs: PricingSlab[],
): bigint {
  if (!Number.isSafeInteger(reports) || reports < 0)
    throw new Error("Enter a whole, non-negative report count");
  return slabs.reduce(
    (sum, slab) =>
      sum +
      BigInt(
        Math.max(0, Math.min(reports, slab.to ?? reports) - slab.from + 1),
      ) *
        BigInt(slab.ratePaise),
    0n,
  );
}

export function reportMonth(date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(date);
  return `${parts.find((p) => p.type === "year")!.value}-${parts.find((p) => p.type === "month")!.value}`;
}

export function validateSellFloor(sell: PricingSlab[], buy: PricingSlab[]) {
  for (const point of new Set([...sell, ...buy].map((s) => s.from))) {
    if (
      slabForReport(sell, point).ratePaise < slabForReport(buy, point).ratePaise
    )
      throw new Error(
        `Sell rate must cover the reseller buy rate at report ${point}.`,
      );
  }
}
