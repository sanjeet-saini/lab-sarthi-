import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import { eq } from "drizzle-orm";
import { createTestDatabase, type TestDatabase } from "../helpers/pglite";
import { createSuperAdminInvite } from "../../scripts/create-super-admin";
import type { MigrationExecutor } from "../../scripts/migrate";
import { invitations, users } from "../../src/server/db/schema";
import { withPlatform } from "../../src/server/db/tenant";

describe("first super administrator CLI", () => {
  let database: TestDatabase;
  const secret = "test-only-bootstrap-session-secret-thirty-two-characters";
  let executor: MigrationExecutor;
  beforeAll(async () => {
    database = await createTestDatabase();
    const adapter = (client: typeof database.pg): MigrationExecutor => ({
      async query(statement, parameters = []) {
        return (
          await client.query<Record<string, unknown>>(statement, [
            ...parameters,
          ])
        ).rows;
      },
      async execute(statement) {
        await client.exec(statement);
      },
      async transaction(callback) {
        return client.transaction((tx) =>
          callback(adapter(tx as unknown as typeof database.pg)),
        );
      },
    });
    executor = adapter(database.pg);
  });
  afterAll(async () => {
    await database?.close();
  });
  it("creates one pending super admin and a seven-day invite matching the auth digest", async () => {
    const before = Date.now();
    const result = await createSuperAdminInvite(executor, {
      email: "FirstAdmin@Example.in",
      appUrl: "https://app.labsarthi.in",
      sessionSecret: secret,
    });
    expect(result.created).toBe(true);
    const token = new URL(result.inviteUrl!).pathname.split("/").at(-1)!;
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const stored = await withPlatform(async (tx) => ({
      user: (
        await tx
          .select()
          .from(users)
          .where(eq(users.email, "firstadmin@example.in"))
      )[0],
      invitation: (await tx.select().from(invitations))[0],
    }));
    expect(stored.user).toMatchObject({
      platformRole: "super_admin",
      mustChangePassword: true,
      passwordHash: null,
    });
    expect(stored.invitation.digest).toBe(
      createHmac("sha256", secret).update(token).digest("hex"),
    );
    expect(stored.invitation.expiresAt.getTime()).toBeGreaterThanOrEqual(
      before + 7 * 86_400_000,
    );
  });
  it("does not reset an activated super admin or create duplicate users", async () => {
    await withPlatform((tx) =>
      tx
        .update(users)
        .set({ mustChangePassword: false })
        .where(eq(users.email, "firstadmin@example.in")),
    );
    const result = await createSuperAdminInvite(executor, {
      email: "firstadmin@example.in",
      appUrl: "https://app.labsarthi.in",
      sessionSecret: secret,
    });
    expect(result).toEqual({ created: false, inviteUrl: null });
    expect(await withPlatform((tx) => tx.select().from(users))).toHaveLength(1);
  });
  it("never promotes an existing ordinary administrator", async () => {
    await withPlatform((tx) =>
      tx
        .insert(users)
        .values({ email: "admin@example.in", platformRole: "admin" }),
    );
    await expect(
      createSuperAdminInvite(executor, {
        email: "admin@example.in",
        appUrl: "https://app.labsarthi.in",
        sessionSecret: secret,
      }),
    ).rejects.toThrow(/existing/i);
    expect(
      (
        await withPlatform((tx) =>
          tx.select().from(users).where(eq(users.email, "admin@example.in")),
        )
      )[0].platformRole,
    ).toBe("admin");
  });
});
