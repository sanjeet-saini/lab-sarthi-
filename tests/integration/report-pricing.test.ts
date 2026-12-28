import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { createTestDatabase, type TestDatabase } from "../helpers/pglite";
import {
  counters,
  invoices,
  labs,
  patients,
  platformSettings,
  users,
  walletLedger,
  wallets,
} from "../../src/server/db/schema";
import { withLab, withPlatform } from "../../src/server/db/tenant";
import { chargeTests, refundTests } from "../../src/server/wallet/wallet";
import {
  getMonthlyPricing,
  getPricingSlabs,
} from "../../src/server/wallet/pricing";
import { savePricing } from "../../src/server/platform/pricing";
import { DEFAULT_PRICING_SLABS, reportMonth } from "../../src/lib/pricing";
import { getPublicPricing } from "../../src/server/marketing";
import { registerCase } from "../../src/server/billing/register";
import { cancelInvoice } from "../../src/server/billing/cancel";
import {
  tests,
  samples,
  pricingSlabs,
  cases,
  invoiceItems,
} from "../../src/server/db/schema";

let db: TestDatabase;
let root: string;
beforeAll(async () => {
  db = await createTestDatabase();
  root = randomUUID();
  await withPlatform((tx) =>
    tx.insert(users).values({
      id: root,
      email: `${root}@example.in`,
      platformRole: "super_admin",
    }),
  );
});
afterAll(async () => {
  vi.useRealTimers();
  await db?.close();
});

async function fixture() {
  const labId = randomUUID();
  const userId = randomUUID();
  const patientId = randomUUID();
  const testId = randomUUID();
  await withPlatform(async (tx) => {
    await tx
      .insert(labs)
      .values({ id: labId, name: "Pricing fixture", perTestRatePaise: 9999n });
    await tx.insert(users).values({
      id: userId,
      labId,
      labRole: "owner",
      email: `${userId}@example.in`,
    });
    await tx.insert(wallets).values({
      labId,
      ownerId: labId,
      ownerType: "lab",
      balancePaise: 100000n,
    });
    await tx.insert(patients).values({
      id: patientId,
      labId,
      name: "Pricing patient",
      gender: "M",
      ageDays: 10000,
    });
    await tx.insert(tests).values({
      id: testId,
      labId,
      name: "Test",
      code: "TEST",
      sampleType: "Serum",
      pricePaise: 10000n,
    });
  });
  return { labId, userId, patientId, testId };
}
type Fixture = Awaited<ReturnType<typeof fixture>>;
async function bill(f: Fixture, totalPaise = 10000n) {
  return withLab(
    f.labId,
    async (tx) =>
      (
        await tx
          .insert(invoices)
          .values({
            labId: f.labId,
            patientId: f.patientId,
            number: randomUUID(),
            idempotencyKey: randomUUID(),
            totalPaise,
            duePaise: totalPaise,
          })
          .returning()
      )[0],
  );
}
async function register(
  f: Fixture,
  options: { free?: boolean; key?: string } = {},
) {
  return registerCase(
    f.labId,
    {
      idempotencyKey: options.key ?? randomUUID(),
      patient: {
        salutation: "Mr",
        name: "Report patient",
        gender: "M",
        age: { y: 30, m: 0, d: 0 },
      },
      testIds: [f.testId],
      ...(options.free
        ? { discount: { type: "pct" as const, value: 100 } }
        : {}),
      payment: { mode: "cash", receivedPaise: 0n },
    },
    f.userId,
  );
}

it.each([
  [499, 100n],
  [500, 75n],
  [1999, 75n],
  [2000, 50n],
])(
  "stores the actual slab rate after %i prior reports",
  async (count, rate) => {
    const f = await fixture();
    const invoice = await bill(f);
    await withLab(f.labId, (tx) =>
      tx.insert(counters).values({
        labId: f.labId,
        key: `report-month:${reportMonth()}`,
        value: count,
      }),
    );
    const result = await withLab(f.labId, (tx) =>
      chargeTests(tx, f.labId, invoice.id, 10, f.userId),
    );
    expect(result.chargedPaise).toBe(rate);
    const [entry] = await withLab(f.labId, (tx) =>
      tx.select().from(walletLedger),
    );
    expect(entry).toMatchObject({
      amountPaise: -rate,
      reportRatePaise: rate,
      reportNumber: count + 1,
      pricingMonth: reportMonth(),
    });
  },
);

it("a fully discounted ₹0 case is free, excluded from volume and stays free when tests are retried", async () => {
  const f = await fixture();
  const key = randomUUID();
  const first = await register(f, { free: true, key });
  const second = await register(f, { free: true, key });
  expect(first).toEqual(second);
  const data = await withLab(f.labId, (tx) => getMonthlyPricing(tx, f.labId));
  expect(data.count).toBe(0);
  const [wallet] = await withLab(f.labId, (tx) => tx.select().from(wallets));
  expect(wallet.balancePaise).toBe(100000n);
});

it("concurrent distinct cases and a duplicate request count exactly twice at a boundary", async () => {
  const f = await fixture();
  await withLab(f.labId, (tx) =>
    tx.insert(counters).values({
      labId: f.labId,
      key: `report-month:${reportMonth()}`,
      value: 499,
    }),
  );
  const key = randomUUID();
  const [a, b, duplicate] = await Promise.all([
    register(f, { key }),
    register(f),
    register(f, { key }),
  ]);
  expect(a).toEqual(duplicate);
  expect(a.invoiceId).not.toBe(b.invoiceId);
  expect(
    (await withLab(f.labId, (tx) => getMonthlyPricing(tx, f.labId))).count,
  ).toBe(501);
  const entries = await withLab(f.labId, (tx) =>
    tx.select().from(walletLedger),
  );
  expect(entries.map((e) => e.reportRatePaise).sort()).toEqual([100n, 75n]);
});

it("month rollover starts a new counter at midnight IST", async () => {
  const f = await fixture();
  const first = await bill(f);
  const second = await bill(f);
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    vi.setSystemTime(new Date("2026-11-30T18:29:59Z"));
    await withLab(f.labId, (tx) =>
      chargeTests(tx, f.labId, first.id, 1, f.userId),
    );
    vi.setSystemTime(new Date("2026-11-30T18:30:00Z"));
    await withLab(f.labId, (tx) =>
      chargeTests(tx, f.labId, second.id, 1, f.userId),
    );
    const entries = await withLab(f.labId, (tx) =>
      tx.select().from(walletLedger),
    );
    expect(entries.map((e) => [e.pricingMonth, e.reportNumber])).toEqual([
      ["2026-11", 1],
      ["2026-12", 1],
    ]);
  } finally {
    vi.useRealTimers();
  }
});

it("lab override wins, reset restores defaults and unauthorized changes fail", async () => {
  const f = await fixture();
  await savePricing(root, f.labId, [{ from: 1, to: null, ratePaise: 25 }]);
  expect(
    (await withLab(f.labId, (tx) => getPricingSlabs(tx, f.labId)))[0].ratePaise,
  ).toBe(25);
  expect(
    (await withLab(f.labId, (tx) => getMonthlyPricing(tx, f.labId))).current
      .name,
  ).toBe("Custom");
  const invoice = await bill(f);
  expect(
    (
      await withLab(f.labId, (tx) =>
        chargeTests(tx, f.labId, invoice.id, 3, f.userId),
      )
    ).chargedPaise,
  ).toBe(25n);
  await expect(
    savePricing(f.userId, f.labId, [{ from: 1, to: null, ratePaise: 0 }]),
  ).rejects.toThrow();
  await savePricing(root, f.labId, null);
  expect(
    (await withLab(f.labId, (tx) => getPricingSlabs(tx, f.labId)))[0].ratePaise,
  ).toBe(100);
});

it("whole-case cancellation returns the stored charge and never decreases volume", async () => {
  const f = await fixture();
  const registered = await register(f);
  await savePricing(root, f.labId, [{ from: 1, to: null, ratePaise: 20 }]);
  expect(
    await cancelInvoice(
      f.labId,
      registered.invoiceId,
      "Before collection",
      f.userId,
    ),
  ).toEqual({ refundedPaise: 100n });
  expect(
    (await withLab(f.labId, (tx) => getMonthlyPricing(tx, f.labId))).count,
  ).toBe(1);
  expect(
    await cancelInvoice(f.labId, registered.invoiceId, "Retry", f.userId),
  ).toEqual({ refundedPaise: 0n });
});

it("partial test cancellation cannot refund a report charge", async () => {
  const f = await fixture();
  const registered = await register(f);
  expect(
    await withLab(f.labId, (tx) =>
      refundTests(
        tx,
        f.labId,
        registered.invoiceId,
        1,
        f.userId,
        "One test removed",
      ),
    ),
  ).toEqual({ refundedPaise: 0n });
  const entries = await withLab(f.labId, (tx) =>
    tx.select().from(walletLedger),
  );
  expect(entries.filter((e) => e.type === "refund")).toHaveLength(0);
});

it("a collected specimen prevents refund of the entire case", async () => {
  const f = await fixture();
  const registered = await register(f);
  await withLab(f.labId, (tx) =>
    tx
      .update(samples)
      .set({ status: "collected", collectedAt: new Date() })
      .where(eq(samples.caseId, registered.caseId)),
  );
  expect(
    await cancelInvoice(
      f.labId,
      registered.invoiceId,
      "After collection",
      f.userId,
    ),
  ).toEqual({ refundedPaise: 0n });
});

it("migration reruns preserve a deliberately configured zero trial credit", async () => {
  await db.pg.exec("RESET ROLE");
  try {
    await db.pg.exec("UPDATE platform_settings SET trial_credit_paise=0");
    await db.pg.exec(
      await readFile(
        "src/server/db/migrations/0009_report_pricing.sql",
        "utf8",
      ),
    );
  } finally {
    await db.pg.exec("SET ROLE app_user");
  }
  const [settings] = await withPlatform((tx) =>
    tx.select().from(platformSettings),
  );
  expect(settings.trialCreditPaise).toBe(0n);
});

it("validates gaps and overlaps before changing saved pricing", async () => {
  const f = await fixture();
  for (const from of [300, 302]) {
    await expect(
      savePricing(root, f.labId, [
        { from: 1, to: 300, ratePaise: 200 },
        { from, to: null, ratePaise: 100 },
      ]),
    ).rejects.toThrow(/contiguous/);
  }
  expect(
    (await withLab(f.labId, (tx) => getPricingSlabs(tx, f.labId)))[0].ratePaise,
  ).toBe(100);
});
it("pricing overrides are isolated by lab and cannot be written by a tenant transaction", async () => {
  const a = await fixture();
  const b = await fixture();
  await savePricing(root, b.labId, [{ from: 1, to: null, ratePaise: 10 }]);
  const rows = await withLab(a.labId, (tx) => tx.select().from(pricingSlabs));
  expect(rows.some((row) => row.labId === b.labId)).toBe(false);
  await expect(
    withLab(a.labId, (tx) =>
      tx
        .insert(pricingSlabs)
        .values({ labId: a.labId, from: 1, to: null, ratePaise: 0 }),
    ),
  ).rejects.toThrow();
});

it.each([false, true])(
  "historical charges follow whole-case refund policy with collected=%s",
  async (collected) => {
    const f = await fixture();
    const invoice = await bill(f);
    await withLab(f.labId, async (tx) => {
      await tx
        .update(invoices)
        .set({ billingModel: "legacy_test" })
        .where(eq(invoices.id, invoice.id));
      const [caseRow] = await tx
        .insert(cases)
        .values({
          labId: f.labId,
          patientId: f.patientId,
          invoiceId: invoice.id,
        })
        .returning();
      await tx.insert(invoiceItems).values({
        labId: f.labId,
        invoiceId: invoice.id,
        testId: f.testId,
        name: "Historical test",
        sampleType: "Serum",
        pricePaise: 10000n,
        chargedPaise: 500n,
      });
      await tx.insert(samples).values({
        labId: f.labId,
        caseId: caseRow.id,
        sampleType: "Serum",
        status: collected ? "collected" : "pending",
        collectedAt: collected ? new Date() : null,
      });
      const [wallet] = await tx
        .update(wallets)
        .set({ balancePaise: 99500n })
        .where(eq(wallets.ownerId, f.labId))
        .returning();
      await tx.insert(walletLedger).values({
        labId: f.labId,
        walletId: wallet.id,
        userId: f.userId,
        type: "debit",
        amountPaise: -500n,
        reason: "Historical test charge",
        ref: `${invoice.id}:charge:initial`,
      });
    });
    expect(
      await withLab(f.labId, (tx) =>
        refundTests(
          tx,
          f.labId,
          invoice.id,
          1,
          f.userId,
          "Partial cancellation",
        ),
      ),
    ).toEqual({ refundedPaise: 0n });
    await withLab(f.labId, (tx) =>
      tx
        .update(invoiceItems)
        .set({ cancelled: true })
        .where(eq(invoiceItems.invoiceId, invoice.id)),
    );
    expect(
      await cancelInvoice(
        f.labId,
        invoice.id,
        "Whole case cancellation",
        f.userId,
      ),
    ).toEqual({ refundedPaise: collected ? 0n : 500n });
  },
);

it("public pricing and new charges use the editable default slabs and trial setting", async () => {
  const defaults = await withPlatform((tx) => getPricingSlabs(tx));
  expect(defaults).toEqual(DEFAULT_PRICING_SLABS);
  const [settings] = await withPlatform((tx) =>
    tx.select().from(platformSettings),
  );
  const originalUrl = process.env.DATABASE_URL;
  process.env.DATABASE_URL = "pglite://injected-test-database";
  try {
    await savePricing(
      root,
      null,
      DEFAULT_PRICING_SLABS.map((s) => ({ ...s, ratePaise: 333 })),
      12345n,
    );
    const published = await getPublicPricing();
    expect(published).toEqual({
      slabs: DEFAULT_PRICING_SLABS.map((s) => ({ ...s, ratePaise: 333 })),
      trialCreditPaise: "12345",
    });
    const f = await fixture();
    const invoice = await bill(f);
    expect(
      (
        await withLab(f.labId, (tx) =>
          chargeTests(tx, f.labId, invoice.id, 1, f.userId),
        )
      ).chargedPaise,
    ).toBe(333n);
  } finally {
    await savePricing(root, null, defaults, settings.trialCreditPaise);
    if (originalUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalUrl;
  }
});
