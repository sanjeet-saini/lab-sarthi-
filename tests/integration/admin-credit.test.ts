import { changeRole, changePlatformUser } from "@/server/platform/people";
import { platformRoles } from "@/server/db/schema";
import { adjust } from "@/server/wallet/wallet";
import { findActiveUser } from "@/server/auth/identity";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { acceptInvitation } from "@/server/auth/invitations";
import { afterAll, beforeAll, it, expect } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDatabase, type TestDatabase } from "../helpers/pglite";
import {
  labs,
  users,
  resellers,
  wallets,
  platformSettings,
  sessions,
  auditLog,
} from "@/server/db/schema";
import { withPlatform } from "@/server/db/tenant";
import { topUp, transferResellerToLab } from "@/server/wallet/wallet";
import { statement } from "@/server/wallet/statement";
import { manageAccount } from "@/server/platform/account-access";
import {
  findAccounts,
  updateLab,
  listLabsForUser,
} from "@/server/platform/labs";
import { hasPlatformPermission } from "@/server/platform/permissions";
import { creditGst } from "@/lib/credit";
import { getPricingSlabs } from "@/server/wallet/pricing";
import {
  signInUser,
  startImpersonation,
  returnToAdmin,
  getSession,
  createSession,
  resolveSession,
  setSessionCookieStoreForTests,
} from "@/server/auth/session";
import { setMailTransportForTests } from "@/server/auth/mailer";
import { tokenDigest } from "@/server/auth/crypto";
import { verifyPassword } from "@/server/auth/password";
import { actingContext } from "@/server/auth/acting-context";
let db: TestDatabase;
const jar = new Map<string, string>(),
  mail: string[] = [];
let root: string,
  admin: string,
  agent: string,
  owner: string,
  lab: string,
  seller: string,
  wallet: string;
beforeAll(async () => {
  process.env.SESSION_SECRET = "isolated-account-test-secret-for-sessions";
  db = await createTestDatabase(async (file, pg) => {
    if (file === "0017_wallet_admin.sql")
      await pg.exec(
        "INSERT INTO labs(name,created_at) VALUES ('Earlier lab','2020-01-01'),('Doctor Path Lab','2021-01-01'); INSERT INTO resellers(name,email) VALUES ('First reseller','first@example.test')",
      );
  });
  setSessionCookieStoreForTests({
    get: (k) => jar.get(k),
    set: (k, v) => {
      jar.set(k, v);
    },
    delete: (k) => {
      jar.delete(k);
    },
  });
  setMailTransportForTests(async (m) => {
    mail.push(m.text);
  });
  await withPlatform(async (tx) => {
    [seller] = (
      await tx
        .insert(resellers)
        .values({ name: "Partner", email: "partner@test.in" })
        .returning()
    ).map((r) => r.id);
    [lab] = (
      await tx
        .insert(labs)
        .values({
          name: "Client",
          status: "trial",
          trialEndsAt: new Date(Date.now() + 86400000),
        })
        .returning()
    ).map((r) => r.id);
    [root, admin, agent, owner] = (
      await tx
        .insert(users)
        .values([
          { email: "root@test.in", platformRole: "super_admin" },
          { email: "admin@test.in", platformRole: "admin" },
          {
            email: "partner@test.in",
            platformRole: "reseller",
            resellerId: seller,
          },
          { email: "owner@test.in", labRole: "owner", labId: lab },
        ])
        .returning()
    ).map((u) => u.id);
    [wallet] = (
      await tx
        .insert(wallets)
        .values([
          { ownerType: "lab", ownerId: lab, labId: lab },
          { ownerType: "reseller", ownerId: seller },
        ])
        .returning()
    ).map((w) => w.id);
  });
});
afterAll(async () => {
  setSessionCookieStoreForTests(null);
  setMailTransportForTests(null);
  await db?.close();
});
it("backfills Doctor Path Lab first and existing reseller codes in order", async () => {
  expect(await findAccounts(root, "ls-c10001")).toEqual([
    { name: "Doctor Path Lab", code: "LS-C10001", page: "labs" },
  ]);
  expect(await findAccounts(agent, "ls-c10001")).toEqual([]);
  const rows = await listLabsForUser(root);
  expect(rows.find((l) => l.name === "Doctor Path Lab")?.customerCode).toBe(
    "LS-C10001",
  );
  expect(rows.find((l) => l.name === "Earlier lab")?.customerCode).toBe(
    "LS-C10002",
  );
  const [first] = await withPlatform((tx) =>
    tx.select().from(resellers).where(eq(resellers.name, "First reseller")),
  );
  expect(first.resellerCode).toBe("LS-R1001");
});
it("rounds GST in paise and records promotional credit without converting a trial", async () => {
  expect(creditGst(103n, "UPI")).toBe(19n);
  const row = await withPlatform((tx) =>
    topUp(tx, "lab", lab, 103n, {
      userId: admin,
      gstPaise: 0n,
      reason: "Promotion",
      reference: "PROMO",
      mode: "Free credit",
    }),
  );
  expect(row).toMatchObject({
    paymentMode: "Free credit",
    paymentReference: "PROMO",
    gstPaise: 0n,
  });
  expect((await listLabsForUser(root)).find((l) => l.id === lab)?.status).toBe(
    "trial",
  );
  expect((await statement(owner, wallet)).rows[0].id).toBe(row.id);
  await expect(statement(agent, wallet)).rejects.toThrow();
});
it("honours admin top-up setting and keeps adjustments a separate permission", async () => {
  await withPlatform((tx) =>
    tx.update(platformSettings).set({ adminCredit: false }),
  );
  const pay = (id: string) =>
    withPlatform((tx) =>
      topUp(tx, "reseller", seller, 100n, {
        userId: id,
        gstPaise: 18n,
        mode: "UPI",
        reason: "Payment",
      }),
    );
  await expect(pay(admin)).rejects.toThrow();
  await expect(pay(agent)).rejects.toThrow();
  await pay(root);
  expect(
    hasPlatformPermission({ platformRole: "admin" }, "wallets.adjust"),
  ).toBe(false);
});
it("moving a lab changes transfer and login-as access while retaining its balance and custom plan", async () => {
  await signInUser(agent);
  await expect(startImpersonation(owner)).rejects.toThrow();
  await updateLab(root, lab, {
    resellerId: seller,
    pricingPlan: "custom",
    slabs: [{ name: "Contract", from: 1, to: null, ratePaise: 185 }],
  });
  expect((await listLabsForUser(agent)).some((l) => l.id === lab)).toBe(true);
  expect(
    (await withPlatform((tx) => getPricingSlabs(tx, lab)))[0].ratePaise,
  ).toBe(185);
  await expect(
    withPlatform((tx) => transferResellerToLab(tx, seller, lab, 101n, agent)),
  ).rejects.toThrow(/insufficient/i);
  await withPlatform((tx) =>
    transferResellerToLab(tx, seller, lab, 90n, agent),
  );
  for (const actor of [root, admin]) {
    await expect(
      withPlatform((tx) =>
        topUp(tx, "lab", lab, 100n, {
          userId: actor,
          gstPaise: 18n,
          reason: "Paid",
        }),
      ),
    ).rejects.toMatchObject({ status: 403 });
  }
  await actingContext.run(
    { actor: root, target: agent, labId: null, action: "transfer" },
    () =>
      withPlatform((tx) => transferResellerToLab(tx, seller, lab, 1n, agent)),
  );
  const events = await withPlatform((tx) =>
    tx.select().from(auditLog).where(eq(auditLog.action, "wallet.transfer")),
  );
  expect(
    events.filter(
      (e) => e.details.impersonatedBy === root && e.userId === agent,
    ),
  ).toHaveLength(2);
  await startImpersonation(owner);
  expect((await getSession())?.impersonatedBy).toBe(agent);
  await expect(startImpersonation(owner)).rejects.toThrow();
  await updateLab(root, lab, { resellerId: null });
  expect(await getSession()).toBeNull();
  await returnToAdmin();
  expect((await getSession())?.user.id).toBe(agent);
  await expect(statement(agent, wallet)).rejects.toThrow();
  expect(
    (
      await withPlatform((tx) =>
        tx.select().from(wallets).where(eq(wallets.id, wallet)),
      )
    )[0].balancePaise,
  ).toBe(194n);
  await withPlatform((tx) =>
    topUp(tx, "lab", lab, 1n, {
      userId: root,
      gstPaise: 0n,
      mode: "Free credit",
      reason: "Direct again",
    }),
  );
});
it("applies configured impersonation permission, absolute expiry, audit tagging and return", async () => {
  jar.clear();
  await signInUser(admin);
  await expect(startImpersonation(owner)).rejects.toThrow();
  await withPlatform((tx) =>
    tx.update(platformSettings).set({ adminImpersonate: true }),
  );
  await startImpersonation(owner);
  const token = jar.get("lab_sarthi_session")!,
    id = tokenDigest(token);
  const session = async () =>
    (
      await withPlatform((tx) =>
        tx.select().from(sessions).where(eq(sessions.id, id)),
      )
    )[0];
  const expires = (await session()).expiresAt.getTime();
  expect(expires - Date.now()).toBeLessThanOrEqual(3600000);
  await getSession();
  expect((await session()).expiresAt.getTime()).toBe(expires);
  await actingContext.run(
    { actor: admin, target: owner, labId: lab, action: "edit" },
    () =>
      withPlatform((tx) =>
        tx
          .insert(auditLog)
          .values({ userId: owner, labId: lab, action: "test.edit" }),
      ),
  );
  expect(
    (
      await withPlatform((tx) =>
        tx.select().from(auditLog).where(eq(auditLog.action, "test.edit")),
      )
    )[0].details.impersonatedBy,
  ).toBe(admin);
  await withPlatform((tx) =>
    tx
      .update(sessions)
      .set({ expiresAt: new Date(Date.now() - 10) })
      .where(eq(sessions.id, id)),
  );
  expect(await getSession()).toBeNull();
  await returnToAdmin();
  expect((await getSession())?.user.id).toBe(admin);
  const ends = await withPlatform((tx) =>
    tx.select().from(auditLog).where(eq(auditLog.action, "impersonation.end")),
  );
  expect(
    ends.some(
      (e) =>
        e.userId === admin &&
        e.entityId === owner &&
        e.details.reason === "expired",
    ),
  ).toBe(true);
});
it("resets credentials, kills old sessions and emails the account ID without the password", async () => {
  const old = await createSession(owner),
    password = "New account password 123";
  await expect(
    manageAccount(agent, owner, "set-password", {
      password,
      confirm: password,
    }),
  ).rejects.toThrow();
  await manageAccount(admin, owner, "set-password", {
    password,
    confirm: password,
  });
  expect(await resolveSession(old)).toBeNull();
  const [u] = await withPlatform((tx) =>
    tx.select().from(users).where(eq(users.id, owner)),
  );
  expect(u.mustChangePassword).toBe(true);
  expect(await verifyPassword(u.passwordHash!, password)).toBe(true);
  expect(mail.at(-1)).toContain("Customer ID: LS-C");
  expect(mail.at(-1)).not.toContain(password);
  await manageAccount(admin, owner, "send-reset");
  expect(mail.at(-1)).toContain("/reset/");
  const token = mail.at(-1)!.match(/\/reset\/([\w-]+)/)![1];
  const profile = {
    name: "Ignored name",
    phone: "9876543210",
    password: "Replacement secure password",
  };
  await expect(acceptInvitation(token, profile)).rejects.toThrow();
  const reset = await acceptInvitation(token, profile, "reset");
  expect(reset.name).toBe(u.name);
  expect(await verifyPassword(reset.passwordHash!, profile.password)).toBe(
    true,
  );
  await expect(acceptInvitation(token, profile, "reset")).rejects.toThrow();
});
it("assigns distinct, permanent sequential customer codes to concurrent creations", async () => {
  const rows = await Promise.all(
    ["one", "two", "three"].map((name) =>
      withPlatform(
        async (tx) => (await tx.insert(labs).values({ name }).returning())[0],
      ),
    ),
  );
  const codes = rows
    .map((r) => Number(r.customerCode.slice(4)))
    .sort((a, b) => a - b);
  expect(codes).toEqual([codes[0], codes[0] + 1, codes[0] + 2]);
  await expect(
    withPlatform((tx) =>
      tx
        .update(labs)
        .set({ customerCode: "LS-C9" })
        .where(eq(labs.id, rows[0].id)),
    ),
  ).rejects.toThrow();
});

it("replaying a paid credit returns the original ledger entry and rejects different amounts", async () => {
  const requestId = randomUUID();
  const post = (amount: bigint) =>
    withPlatform((tx) =>
      topUp(tx, "lab", lab, amount, {
        userId: root,
        gstPaise: creditGst(amount, "Cash"),
        mode: "Cash",
        reason: "Customer payment",
        requestId,
      }),
    );
  const [first, second] = await Promise.all([post(502n), post(502n)]);
  expect(second.id).toBe(first.id);
  await expect(post(503n)).rejects.toThrow(/already been used/);
});
it("selecting reseller or standard pricing removes a custom override and direct labs cannot select reseller", async () => {
  await expect(
    updateLab(root, lab, { pricingPlan: "reseller" }),
  ).rejects.toThrow(/available pricing plan/);
  const assigned = await updateLab(root, lab, {
    resellerId: seller,
    pricingPlan: "reseller",
  });
  expect(assigned.pricingPlan).toBe("reseller");
  expect(
    (await withPlatform((tx) => getPricingSlabs(tx, lab)))[0].ratePaise,
  ).toBe(100);
  expect((await updateLab(root, lab, { resellerId: null })).pricingPlan).toBe(
    "standard",
  );
});

it("reapplying account migrations retains issued codes and concurrent reseller creations remain unique", async () => {
  const previous = (await listLabsForUser(root))
    .map((r) => r.customerCode)
    .sort();
  await db.pg.exec("RESET ROLE");
  try {
    for (const file of [
      "0017_wallet_admin.sql",
      "0018_workspace_access.sql",
      "0019_reseller_reports.sql",
      "0020_platform_roles.sql",
    ])
      await db.pg.exec(
        await readFile("src/server/db/migrations/" + file, "utf8"),
      );
  } finally {
    await db.pg.exec("SET ROLE app_user");
  }
  expect(
    (await listLabsForUser(root)).map((r) => r.customerCode).sort(),
  ).toEqual(previous);
  const rows = await Promise.all(
    ["north", "south"].map((name) =>
      withPlatform(
        async (tx) =>
          (
            await tx
              .insert(resellers)
              .values({ name, email: name + "@test.in" })
              .returning()
          )[0],
      ),
    ),
  );
  expect(new Set(rows.map((r) => r.resellerCode)).size).toBe(2);
  expect(rows.every((r) => /^LS-R\d+$/.test(r.resellerCode))).toBe(true);
});

it("enforces custom grants, self protection, user lifecycle, role reassignment and soft deletion", async () => {
  const roleData = {
    name: "Corrections",
    description: "Correct wallet errors",
    permissions: ["wallets.view", "wallets.adjust"],
  };
  await changeRole(root, roleData);
  const [role] = await withPlatform((tx) =>
    tx
      .select()
      .from(platformRoles)
      .where(eq(platformRoles.name, roleData.name)),
  );
  const [person] = await withPlatform((tx) =>
    tx
      .insert(users)
      .values({
        name: "Customer service",
        email: "corrections@test.in",
        platformRole: "admin",
      })
      .returning(),
  );
  const edit = {
    name: "Accounts operator",
    email: person.email,
    phone: "9876543210",
    role: role.id,
  };
  await changePlatformUser(root, person.id, "edit", edit);
  await withPlatform((tx) =>
    adjust(tx, "lab", lab, 10n, person.id, "Correct entry"),
  );
  await expect(
    withPlatform((tx) =>
      topUp(tx, "lab", lab, 100n, {
        userId: person.id,
        gstPaise: 18n,
        reason: "Paid",
      }),
    ),
  ).rejects.toMatchObject({ status: 403 });
  await expect(
    changeRole(person.id, { ...roleData, id: role.id }),
  ).rejects.toMatchObject({ status: 403 });
  await expect(
    changeRole(root, { ...roleData, id: role.id, remove: true }),
  ).rejects.toMatchObject({ status: 409 });
  const session = await createSession(person.id);
  for (const action of ["suspend", "disable", "delete"])
    await expect(
      changePlatformUser(root, root, action, {
        reason: "Review",
        confirm: "root@test.in",
      }),
    ).rejects.toThrow();
  await expect(
    changePlatformUser(root, root, "edit", { ...edit, email: "root@test.in" }),
  ).rejects.toThrow();
  await changePlatformUser(root, person.id, "suspend", {
    reason: "Review",
    until: new Date(Date.now() + 60000).toISOString(),
  });
  expect(await resolveSession(session)).toBeNull();
  expect(
    await withPlatform((tx) => findActiveUser(tx, person.email)),
  ).toBeNull();
  await withPlatform((tx) =>
    tx
      .update(users)
      .set({ suspensionUntil: new Date(0) })
      .where(eq(users.id, person.id)),
  );
  expect(
    (await withPlatform((tx) => findActiveUser(tx, person.email)))?.id,
  ).toBe(person.id);
  await changePlatformUser(root, person.id, "disable", {});
  await expect(createSession(person.id)).rejects.toThrow();
  await changePlatformUser(root, person.id, "enable", {});
  await changeRole(root, {
    ...roleData,
    id: role.id,
    remove: true,
    reassign: "admin",
  });
  await expect(
    withPlatform((tx) => adjust(tx, "lab", lab, 1n, person.id, "Correction")),
  ).rejects.toThrow();
  await expect(
    changePlatformUser(root, person.id, "delete", { confirm: "wrong" }),
  ).rejects.toThrow();
  await changePlatformUser(root, person.id, "delete", {
    confirm: person.email,
  });
  await expect(
    changePlatformUser(root, person.id, "enable", {}),
  ).rejects.toMatchObject({ status: 404 });
  expect(
    await withPlatform((tx) =>
      tx.select().from(users).where(eq(users.email, person.email)),
    ),
  ).toHaveLength(1);
});
