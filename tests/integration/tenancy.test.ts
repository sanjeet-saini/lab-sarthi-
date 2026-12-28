import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { createTestDatabase, type TestDatabase } from "../helpers/pglite";
import {
  labs,
  patients,
  users,
  wallets,
  walletLedger,
} from "../../src/server/db/schema";
import { withLab, withPlatform } from "../../src/server/db/tenant";

const LAB_A = "10000000-0000-4000-8000-000000000001";
const LAB_B = "10000000-0000-4000-8000-000000000002";
const ACTOR_ID = "10000000-0000-4000-8000-000000000003";
const WALLET_B = "10000000-0000-4000-8000-000000000004";

describe("database tenant isolation", () => {
  let database: TestDatabase;

  beforeAll(async () => {
    database = await createTestDatabase();
    await withPlatform(async (tx) => {
      await tx.insert(labs).values([
        { id: LAB_A, name: "Lab A" },
        { id: LAB_B, name: "Lab B" },
      ]);
      await tx.insert(patients).values([
        { labId: LAB_A, name: "Patient A", gender: "M", ageDays: 7300 },
        { labId: LAB_B, name: "Patient B", gender: "F", ageDays: 7300 },
      ]);
      await tx.insert(users).values({
        id: ACTOR_ID,
        name: "Wallet administrator",
        email: "tenancy-wallet-admin@example.in",
        platformRole: "super_admin",
      });
      await tx.insert(wallets).values({
        id: WALLET_B,
        labId: LAB_B,
        ownerType: "lab",
        ownerId: LAB_B,
      });
    });
  }, 30_000);

  afterAll(async () => {
    await database?.close();
  });

  it("a lab transaction can read its own rate but cannot see other lab settings", async () => {
    const rows = await withLab(LAB_A, (tx) => tx.select().from(labs));
    expect(rows.map((row) => row.id)).toEqual([LAB_A]);
  });
  it("fresh permission checks can read only users in the current lab", async () => {
    await withPlatform((tx) =>
      tx.insert(users).values([
        {
          labId: LAB_A,
          email: "own-a@example.in",
          name: "A owner",
          labRole: "owner",
        },
        {
          labId: LAB_B,
          email: "own-b@example.in",
          name: "B owner",
          labRole: "owner",
        },
      ]),
    );
    const rows = await withLab(LAB_A, (tx) =>
      tx.select({ email: users.email }).from(users),
    );
    expect(rows.map((row) => row.email)).toEqual(["own-a@example.in"]);
  });

  it("runs as a non-superuser that cannot bypass row-level security", async () => {
    const result = await database.pg.query<{
      rolsuper: boolean;
      rolbypassrls: boolean;
    }>(
      "SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user",
    );
    expect(result.rows).toEqual([{ rolsuper: false, rolbypassrls: false }]);
  });

  it("withLab A returns only patient A even without a WHERE clause", async () => {
    const rows = await withLab(LAB_A, (tx) => tx.select().from(patients));
    expect(rows.map((row) => row.name)).toEqual(["Patient A"]);
    const other = await withLab(LAB_B, (tx) => tx.select().from(patients));
    expect(other.map((row) => row.name)).toEqual(["Patient B"]);
  });

  it("cannot insert a patient belonging to B inside withLab A", async () => {
    await expect(
      withLab(LAB_A, (tx) =>
        tx.insert(patients).values({
          labId: LAB_B,
          name: "Forbidden cross-tenant patient",
          gender: "M",
          ageDays: 100,
        }),
      ),
    ).rejects.toThrow();
    const rows = await withPlatform((tx) => tx.select().from(patients));
    expect(rows).toHaveLength(2);
  });

  it("withPlatform can inspect both labs and transaction settings do not leak", async () => {
    const rows = await withPlatform((tx) => tx.select().from(patients));
    expect(rows).toHaveLength(2);
    const visibleOutsideRequest = await database.db.select().from(patients);
    expect(visibleOutsideRequest).toEqual([]);
    await withLab(LAB_A, async (tx) => {
      const setting = await tx.execute(
        sql`select current_setting('app.lab_id', true) as lab_id`,
      );
      expect(setting).toBeTruthy();
    });
  });

  it("rejects a lab wallet with a NULL lab_id even through the platform path", async () => {
    await expect(
      withPlatform((tx) =>
        tx.insert(wallets).values({
          labId: null,
          ownerType: "lab",
          ownerId: LAB_A,
        }),
      ),
    ).rejects.toThrow();
  });

  it("rejects an A-owned ledger row referencing B wallet", async () => {
    await expect(
      withLab(LAB_A, (tx) =>
        tx.insert(walletLedger).values({
          labId: LAB_A,
          walletId: WALLET_B,
          type: "credit",
          amountPaise: 100n,
          reason: "Forbidden cross-tenant wallet reference",
          userId: ACTOR_ID,
        }),
      ),
    ).rejects.toThrow();
  });

  it("allows a ledger row when its lab and wallet belong together", async () => {
    const rows = await withLab(LAB_B, (tx) =>
      tx
        .insert(walletLedger)
        .values({
          labId: LAB_B,
          walletId: WALLET_B,
          type: "credit",
          amountPaise: 100n,
          reason: "Valid tenant wallet reference",
          userId: ACTOR_ID,
        })
        .returning(),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].labId).toBe(LAB_B);
  });
});
