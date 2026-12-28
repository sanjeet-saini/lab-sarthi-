import { reportMonth } from "../../src/lib/pricing";
import { saveResellerPricing } from "../../src/server/platform/pricing";
import { listPlatformData } from "../../src/server/platform/labs";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { createTestDatabase, type TestDatabase } from "../helpers/pglite";
import {
  counters,
  resellerMonths,
  platformSettings,
  invoices,
  labs,
  patients,
  resellers,
  users,
  walletLedger,
  wallets,
} from "../../src/server/db/schema";
import { withLab, withPlatform } from "../../src/server/db/tenant";
import {
  adjust,
  chargeTests,
  InsufficientBalanceError,
  refundAmount,
  topUp,
  transferResellerToLab,
} from "../../src/server/wallet/wallet";

const ROOT = "40000000-0000-4000-8000-000000000001";
const LAB_A = "40000000-0000-4000-8000-000000000002";
const LAB_B = "40000000-0000-4000-8000-000000000003";
const SELLER_A = "40000000-0000-4000-8000-000000000004";
const SELLER_B = "40000000-0000-4000-8000-000000000005";
const USER_A = "40000000-0000-4000-8000-000000000006";
const USER_B = "40000000-0000-4000-8000-000000000007";
const OWNER = "40000000-0000-4000-8000-000000000008";
const PATIENT_A = "40000000-0000-4000-8000-000000000009";
const PATIENT_B = "40000000-0000-4000-8000-00000000000a";

describe("immutable wallet ledger", () => {
  let database: TestDatabase;
  beforeAll(async () => {
    database = await createTestDatabase();
    await withPlatform(async (tx) => {
      await tx.insert(resellers).values([
        { id: SELLER_A, name: "Wallet seller A", email: "wallet-a@example.in" },
        { id: SELLER_B, name: "Wallet seller B", email: "wallet-b@example.in" },
      ]);
      await tx.insert(labs).values([
        {
          id: LAB_A,
          name: "Wallet lab A",
          resellerId: SELLER_A,
          perTestRatePaise: 500n,
        },
        {
          id: LAB_B,
          name: "Wallet lab B",
          resellerId: SELLER_B,
          perTestRatePaise: 500n,
        },
      ]);
      await tx.insert(users).values([
        {
          id: ROOT,
          email: "wallet-root@example.in",
          platformRole: "super_admin",
        },
        {
          id: USER_A,
          email: "wallet-a@example.in",
          platformRole: "reseller",
          resellerId: SELLER_A,
        },
        {
          id: USER_B,
          email: "wallet-b@example.in",
          platformRole: "reseller",
          resellerId: SELLER_B,
        },
        {
          id: OWNER,
          email: "wallet-owner@example.in",
          labId: LAB_A,
          labRole: "owner",
        },
      ]);
      await tx.insert(patients).values([
        {
          id: PATIENT_A,
          labId: LAB_A,
          name: "Wallet patient A",
          gender: "M",
          ageDays: 10000,
        },
        {
          id: PATIENT_B,
          labId: LAB_B,
          name: "Wallet patient B",
          gender: "F",
          ageDays: 10000,
        },
      ]);
      await tx.insert(wallets).values([
        {
          labId: LAB_A,
          ownerType: "lab",
          ownerId: LAB_A,
          balancePaise: 100000n,
        },
        {
          labId: LAB_B,
          ownerType: "lab",
          ownerId: LAB_B,
          balancePaise: 100000n,
        },
        { ownerType: "reseller", ownerId: SELLER_A, balancePaise: 50000n },
        { ownerType: "reseller", ownerId: SELLER_B, balancePaise: 50000n },
      ]);
    });
  });
  beforeEach(async () => {
    await withPlatform(async (tx) => {
      await tx
        .update(wallets)
        .set({ balancePaise: 100000n })
        .where(eq(wallets.ownerType, "lab"));
      await tx
        .update(wallets)
        .set({ balancePaise: 50000n })
        .where(eq(wallets.ownerType, "reseller"));
      await tx
        .update(labs)
        .set({ perTestRatePaise: 500n, resellerId: SELLER_A })
        .where(eq(labs.id, LAB_A));
    });
  });
  afterAll(async () => {
    await database?.close();
  });
  async function invoice(labId = LAB_A) {
    const key = randomUUID();
    return withPlatform(
      async (tx) =>
        (
          await tx
            .insert(invoices)
            .values({
              labId,
              patientId: labId === LAB_A ? PATIENT_A : PATIENT_B,
              number: key,
              idempotencyKey: key,
              totalPaise: 100n,
              duePaise: 100n,
            })
            .returning()
        )[0],
    );
  }
  async function balance(ownerId = LAB_A) {
    return withPlatform(
      async (tx) =>
        (await tx.select().from(wallets).where(eq(wallets.ownerId, ownerId)))[0]
          .balancePaise,
    );
  }

  it("topUp 100000 paise credits 100000, records gst 18000", async () => {
    await withPlatform((tx) =>
      tx.update(labs).set({ resellerId: null }).where(eq(labs.id, LAB_A)),
    );
    await withPlatform((tx) =>
      tx
        .update(wallets)
        .set({ balancePaise: 0n })
        .where(eq(wallets.ownerId, LAB_A)),
    );
    const row = await withPlatform((tx) =>
      topUp(tx, "lab", LAB_A, 100000n, {
        userId: ROOT,
        gstPaise: 18000n,
        reason: "Bank transfer received",
      }),
    );
    expect(await balance()).toBe(100000n);
    expect(row).toMatchObject({
      type: "credit",
      amountPaise: 100000n,
      gstPaise: 18000n,
    });
  });

  it("one case with three tests produces one report debit", async () => {
    const bill = await invoice();
    expect(
      await withLab(LAB_A, (tx) => chargeTests(tx, LAB_A, bill.id, 3, OWNER)),
    ).toEqual({ chargedPaise: 100n });
    expect(await balance()).toBe(99900n);
    const rows = await withLab(LAB_A, (tx) =>
      tx
        .select()
        .from(walletLedger)
        .where(eq(walletLedger.ref, `${bill.id}:charge:initial`)),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ type: "debit", amountPaise: -100n });
  });

  it("insufficient balance throws and writes nothing", async () => {
    const bill = await invoice();
    await withPlatform((tx) =>
      tx
        .update(wallets)
        .set({ balancePaise: 99n })
        .where(eq(wallets.ownerId, LAB_A)),
    );
    await expect(
      withLab(LAB_A, (tx) => chargeTests(tx, LAB_A, bill.id, 2, OWNER)),
    ).rejects.toBeInstanceOf(InsufficientBalanceError);
    expect(await balance()).toBe(99n);
    expect(
      await withLab(LAB_A, (tx) =>
        tx
          .select()
          .from(walletLedger)
          .where(eq(walletLedger.ref, `${bill.id}:charge:initial`)),
      ),
    ).toEqual([]);
  });

  it("concurrent charges never take balance below 0", async () => {
    const [first, second] = await Promise.all([invoice(), invoice()]);
    await withPlatform((tx) =>
      tx
        .update(wallets)
        .set({ balancePaise: 100n })
        .where(eq(wallets.ownerId, LAB_A)),
    );
    const outcomes = await Promise.allSettled([
      withLab(LAB_A, (tx) => chargeTests(tx, LAB_A, first.id, 1, OWNER)),
      withLab(LAB_A, (tx) => chargeTests(tx, LAB_A, second.id, 1, OWNER)),
    ]);
    expect(
      outcomes.filter((outcome) => outcome.status === "fulfilled"),
    ).toHaveLength(1);
    expect(
      outcomes.filter((outcome) => outcome.status === "rejected"),
    ).toHaveLength(1);
    expect(await balance()).toBe(0n);
  });

  it("reseller transfer moves balance and appends balanced transfer rows", async () => {
    await withPlatform((tx) =>
      transferResellerToLab(tx, SELLER_A, LAB_A, 15000n, USER_A),
    );
    expect(await balance(SELLER_A)).toBe(35000n);
    expect(await balance(LAB_A)).toBe(115000n);
    const rows = await withPlatform((tx) =>
      tx.select().from(walletLedger).where(eq(walletLedger.type, "transfer")),
    );
    expect(rows).toHaveLength(2);
    expect(rows.reduce((sum, row) => sum + row.amountPaise, 0n)).toBe(0n);
  });

  it("rejects negative/zero topups, invalid GST and overdrawing adjustments", async () => {
    await expect(
      withPlatform((tx) =>
        topUp(tx, "lab", LAB_A, -1n, {
          userId: ROOT,
          gstPaise: 0n,
          reason: "Invalid",
        }),
      ),
    ).rejects.toThrow();
    await expect(
      withPlatform((tx) =>
        topUp(tx, "lab", LAB_A, 0n, {
          userId: ROOT,
          gstPaise: 0n,
          reason: "Invalid",
        }),
      ),
    ).rejects.toThrow();
    await expect(
      withPlatform((tx) =>
        topUp(tx, "lab", LAB_A, 100000n, {
          userId: ROOT,
          gstPaise: 0n,
          reason: "Invalid GST",
        }),
      ),
    ).rejects.toThrow();
    await expect(
      withPlatform((tx) =>
        adjust(tx, "lab", LAB_A, -100001n, ROOT, "Cannot overdraw"),
      ),
    ).rejects.toBeInstanceOf(InsufficientBalanceError);
    expect(await balance()).toBe(100000n);
  });

  it("blocks direct and super-admin transfer credits for a reseller lab, while permitting a reasoned adjustment", async () => {
    await expect(
      withPlatform((tx) =>
        topUp(tx, "lab", LAB_A, 100n, {
          userId: ROOT,
          reason: "cash",
          gstPaise: 18n,
        }),
      ),
    ).rejects.toMatchObject({
      status: 403,
      message: expect.stringContaining("Wallet seller A (LS-R"),
    });
    await expect(
      withPlatform((tx) =>
        transferResellerToLab(tx, SELLER_A, LAB_A, 100n, ROOT),
      ),
    ).rejects.toMatchObject({ status: 403 });
    await withPlatform((tx) =>
      adjust(tx, "lab", LAB_A, 100n, ROOT, "Correct statement"),
    );
    expect(await balance()).toBe(100100n);
  });
  it("rejects cross-reseller transfers and unauthorized source wallets", async () => {
    await expect(
      withPlatform((tx) =>
        transferResellerToLab(tx, SELLER_A, LAB_B, 1000n, USER_A),
      ),
    ).rejects.toThrow();
    await expect(
      withPlatform((tx) =>
        transferResellerToLab(tx, SELLER_A, LAB_A, 1000n, USER_B),
      ),
    ).rejects.toThrow();
    expect(await balance(SELLER_A)).toBe(50000n);
    expect(await balance(LAB_A)).toBe(100000n);
  });

  it("suspended resellers cannot transfer and lab owners cannot create paid topups", async () => {
    await expect(
      withPlatform((tx) =>
        topUp(tx, "lab", LAB_A, 100n, {
          userId: OWNER,
          gstPaise: 18n,
          reason: "Unauthorized topup",
        }),
      ),
    ).rejects.toThrow();
    await withPlatform((tx) =>
      tx
        .update(resellers)
        .set({ status: "suspended" })
        .where(eq(resellers.id, SELLER_A)),
    );
    try {
      await expect(
        withPlatform((tx) =>
          transferResellerToLab(tx, SELLER_A, LAB_A, 1000n, USER_A),
        ),
      ).rejects.toThrow();
    } finally {
      await withPlatform((tx) =>
        tx
          .update(resellers)
          .set({ status: "active" })
          .where(eq(resellers.id, SELLER_A)),
      );
    }
    expect(await balance(SELLER_A)).toBe(50000n);
  });

  it("a funded reseller transfer converts only an assigned trial and cannot mint credit", async () => {
    await withPlatform((tx) =>
      tx
        .update(labs)
        .set({
          status: "trial",
          trialStartedAt: new Date(),
          trialEndsAt: new Date(Date.now() + 7 * 86400000),
        })
        .where(eq(labs.id, LAB_A)),
    );
    try {
      await expect(
        withPlatform((tx) =>
          topUp(tx, "lab", LAB_A, 1000n, {
            userId: USER_B,
            gstPaise: 180n,
            reason: "Wrong reseller",
          }),
        ),
      ).rejects.toThrow();
      await expect(
        withPlatform((tx) =>
          topUp(tx, "lab", LAB_A, 1000n, {
            userId: USER_A,
            gstPaise: 180n,
            reason: "Assigned lab paid top-up",
          }),
        ),
      ).rejects.toThrow();
      await expect(
        withPlatform((tx) =>
          transferResellerToLab(tx, SELLER_A, LAB_A, 50001n, USER_A),
        ),
      ).rejects.toThrow();
      await withPlatform((tx) =>
        transferResellerToLab(tx, SELLER_A, LAB_A, 1000n, USER_A),
      );
      const [lab] = await withPlatform((tx) =>
        tx.select().from(labs).where(eq(labs.id, LAB_A)),
      );
      expect(lab.status).toBe("active");
      expect(lab.paidTopUpAt).toBeInstanceOf(Date);
      expect(await balance()).toBe(101000n);
      expect(await balance(SELLER_A)).toBe(49000n);
    } finally {
      await withPlatform((tx) =>
        tx
          .update(labs)
          .set({
            status: "active",
            trialStartedAt: null,
            trialEndsAt: null,
            paidTopUpAt: null,
          })
          .where(eq(labs.id, LAB_A)),
      );
    }
  });

  it("charge idempotence and refunds use original charged amount after a rate change", async () => {
    const bill = await invoice();
    await withLab(LAB_A, (tx) => chargeTests(tx, LAB_A, bill.id, 2, OWNER));
    await withLab(LAB_A, (tx) => chargeTests(tx, LAB_A, bill.id, 2, OWNER));
    expect(await balance()).toBe(99900n);
    await withPlatform((tx) =>
      tx.update(labs).set({ perTestRatePaise: 900n }).where(eq(labs.id, LAB_A)),
    );
    expect(
      await withLab(LAB_A, (tx) =>
        refundAmount(
          tx,
          LAB_A,
          bill.id,
          100n,
          OWNER,
          "Cancelled before collection",
        ),
      ),
    ).toEqual({ refundedPaise: 100n });
    await withLab(LAB_A, (tx) =>
      refundAmount(
        tx,
        LAB_A,
        bill.id,
        100n,
        OWNER,
        "Cancelled before collection",
      ),
    );
    expect(await balance()).toBe(100000n);
    await expect(
      withLab(LAB_A, (tx) =>
        refundAmount(
          tx,
          LAB_A,
          bill.id,
          1n,
          OWNER,
          "Excess refund",
          `${bill.id}:refund:excess`,
        ),
      ),
    ).rejects.toThrow();
  });

  it("ledger rows cannot be updated or deleted by app_user", async () => {
    await withPlatform((tx) =>
      tx.update(labs).set({ resellerId: null }).where(eq(labs.id, LAB_A)),
    );
    const row = await withPlatform((tx) =>
      topUp(tx, "lab", LAB_A, 100n, {
        userId: ROOT,
        gstPaise: 18n,
        reason: "Immutable ledger test",
      }),
    );
    await expect(
      withPlatform((tx) =>
        tx
          .update(walletLedger)
          .set({ amountPaise: 999n })
          .where(eq(walletLedger.id, row.id)),
      ),
    ).rejects.toThrow();
    await expect(
      withPlatform((tx) =>
        tx.delete(walletLedger).where(eq(walletLedger.id, row.id)),
      ),
    ).rejects.toThrow();
    const [stored] = await withPlatform((tx) =>
      tx
        .select()
        .from(walletLedger)
        .where(
          and(eq(walletLedger.id, row.id), eq(walletLedger.amountPaise, 100n)),
        ),
    );
    expect(stored).toBeTruthy();
  });

  it("uses combined reseller volume and independent lab sell slabs, with atomic insufficient-funds handling", async () => {
    const month = reportMonth();
    const tier = (from: number, to: number | null, ratePaise: number) => ({
      name: "Volume",
      from,
      to,
      ratePaise,
    });
    const buy = [tier(1, 500, 100), tier(501, null, 40)];
    const sell = [tier(1, 500, 140), tier(501, null, 90)];
    await saveResellerPricing(ROOT, SELLER_A, "buy", buy);
    await expect(
      saveResellerPricing(USER_A, SELLER_A, "sell", [
        tier(1, 600, 99),
        tier(601, null, 120),
      ]),
    ).rejects.toThrow(/buy rate/);
    await saveResellerPricing(USER_A, SELLER_A, "sell", sell);
    await expect(
      saveResellerPricing(USER_B, SELLER_A, "sell", sell),
    ).rejects.toMatchObject({ status: 403 });
    await withPlatform(async (tx) => {
      await tx
        .update(labs)
        .set({ resellerId: SELLER_A })
        .where(eq(labs.id, LAB_B));
      for (const id of [LAB_A, LAB_B])
        await tx
          .insert(counters)
          .values({ labId: id, key: "report-month:" + month, value: 250 })
          .onConflictDoUpdate({
            target: [counters.labId, counters.key],
            set: { value: 250 },
          });
      await tx
        .insert(resellerMonths)
        .values({ resellerId: SELLER_A, month, reports: 500 })
        .onConflictDoUpdate({
          target: [resellerMonths.resellerId, resellerMonths.month],
          set: { reports: 500 },
        });
      await tx
        .update(wallets)
        .set({ balancePaise: 40n })
        .where(eq(wallets.ownerId, SELLER_A));
    });
    const first = await invoice(LAB_A),
      second = await invoice(LAB_B);
    const bill = (id: string, inv: string) =>
      withLab(id, (tx) => chargeTests(tx, id, inv, 1, OWNER));
    expect(await bill(LAB_A, first.id)).toEqual({ chargedPaise: 140n });
    expect(await balance(SELLER_A)).toBe(0n);
    await expect(bill(LAB_B, second.id)).rejects.toThrow(
      /reseller has insufficient/i,
    );
    expect(await balance(LAB_B)).toBe(100000n);
    await withPlatform((tx) =>
      tx
        .insert(platformSettings)
        .values({ id: 1, resellerNegative: true })
        .onConflictDoUpdate({
          target: platformSettings.id,
          set: { resellerNegative: true },
        }),
    );
    expect(await bill(LAB_B, second.id)).toEqual({ chargedPaise: 140n });
    expect(await bill(LAB_B, second.id)).toEqual({ chargedPaise: 140n });
    expect(await balance(SELLER_A)).toBe(-40n);
    const rows = await withPlatform((tx) =>
      tx
        .select()
        .from(walletLedger)
        .where(eq(walletLedger.ref, second.id + ":charge:initial")),
    );
    expect(rows).toHaveLength(2);
    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          amountPaise: -140n,
          reportNumber: 251,
          marginPaise: 100n,
        }),
        expect.objectContaining({
          amountPaise: -40n,
          reportNumber: 502,
          marginPaise: 100n,
        }),
      ]),
    );
    expect(
      Number((await listPlatformData(USER_A, "overview")).earnings?.margin),
    ).toBeGreaterThanOrEqual(200);
  });
});
