import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDatabase, type TestDatabase } from "../helpers/pglite";
import {
  auditLog,
  labs,
  notifications,
  rolePermissions,
  users,
} from "../../src/server/db/schema";
import { withLab, withPlatform } from "../../src/server/db/tenant";
import { requestWalletTopUp } from "../../src/server/wallet/requests";

const LAB_A = "41000000-0000-4000-8000-000000000001";
const LAB_B = "41000000-0000-4000-8000-000000000002";
const OWNER_A = "41000000-0000-4000-8000-000000000003";
const OWNER_B = "41000000-0000-4000-8000-000000000004";
const TECHNICIAN = "41000000-0000-4000-8000-000000000005";
const RECEPTION = "41000000-0000-4000-8000-000000000006";
const FORCED_PROFILE = "41000000-0000-4000-8000-000000000007";

describe("wallet top-up requests", () => {
  let database: TestDatabase;

  beforeAll(async () => {
    database = await createTestDatabase();
    await withPlatform(async (tx) => {
      await tx.insert(labs).values([
        { id: LAB_A, name: "Wallet request lab A" },
        { id: LAB_B, name: "Wallet request lab B" },
      ]);
      await tx.insert(users).values([
        {
          id: OWNER_A,
          labId: LAB_A,
          labRole: "owner",
          email: "wallet-request-owner-a@example.in",
        },
        {
          id: OWNER_B,
          labId: LAB_B,
          labRole: "owner",
          email: "wallet-request-owner-b@example.in",
        },
        {
          id: TECHNICIAN,
          labId: LAB_A,
          labRole: "technician",
          email: "wallet-request-tech@example.in",
        },
        {
          id: RECEPTION,
          labId: LAB_A,
          labRole: "reception",
          email: "wallet-request-reception@example.in",
        },
        {
          id: FORCED_PROFILE,
          labId: LAB_A,
          labRole: "owner",
          email: "wallet-request-profile@example.in",
          mustChangePassword: true,
        },
      ]);
      await tx
        .insert(rolePermissions)
        .values({
          labId: LAB_A,
          role: "reception",
          permission: "wallet.view",
          enabled: false,
        });
    });
  });

  afterAll(async () => {
    await database?.close();
  });

  it("authorized requests create a lab-scoped notification and immutable audit entry", async () => {
    const request = await requestWalletTopUp(
      LAB_A,
      { amountPaise: 100000n, reason: "Credit for the next patient batch" },
      OWNER_A,
    );
    expect(request).toMatchObject({ labId: LAB_A, type: "wallet_topup" });
    expect(request.message).toContain("1,000.00");
    const events = await withLab(LAB_A, (tx) =>
      tx.select().from(auditLog).where(eq(auditLog.entityId, request.id)),
    );
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      action: "wallet.topup_requested",
      userId: OWNER_A,
      details: {
        amountPaise: "100000",
        reason: "Credit for the next patient batch",
      },
    });
    expect(
      await withLab(LAB_B, (tx) => tx.select().from(notifications)),
    ).toEqual([]);
  });

  it("a different lab owner cannot create a request for this lab", async () => {
    await expect(
      requestWalletTopUp(
        LAB_A,
        { amountPaise: 100n, reason: "Wrong lab request" },
        OWNER_B,
      ),
    ).rejects.toThrow("Permission denied");
  });

  it("wallet.view is enforced for both default roles and role overrides", async () => {
    for (const userId of [TECHNICIAN, RECEPTION, FORCED_PROFILE]) {
      await expect(
        requestWalletTopUp(
          LAB_A,
          { amountPaise: 100n, reason: "Not permitted request" },
          userId,
        ),
      ).rejects.toThrow("Permission denied");
    }
  });

  it("invalid amounts and reasons write no notification or audit entry", async () => {
    const before = await withLab(LAB_A, async (tx) => ({
      notifications: await tx.select().from(notifications),
      audit: await tx.select().from(auditLog),
    }));
    for (const input of [
      { amountPaise: 0n, reason: "Zero requested credit" },
      { amountPaise: -100n, reason: "Negative requested credit" },
      { amountPaise: 100n, reason: "   " },
      { amountPaise: 100n, reason: "x".repeat(1001) },
    ]) {
      await expect(requestWalletTopUp(LAB_A, input, OWNER_A)).rejects.toThrow();
    }
    const after = await withLab(LAB_A, async (tx) => ({
      notifications: await tx.select().from(notifications),
      audit: await tx.select().from(auditLog),
    }));
    expect(after).toEqual(before);
  });

  it("suspended labs cannot request new wallet credit", async () => {
    await withPlatform((tx) =>
      tx.update(labs).set({ status: "suspended" }).where(eq(labs.id, LAB_B)),
    );
    await expect(
      requestWalletTopUp(
        LAB_B,
        { amountPaise: 100n, reason: "Suspended lab request" },
        OWNER_B,
      ),
    ).rejects.toThrow("Permission denied");
  });
});
