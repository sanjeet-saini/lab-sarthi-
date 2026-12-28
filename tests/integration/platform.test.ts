import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDatabase, type TestDatabase } from "../helpers/pglite";
import {
  auditLog,
  deleteRequests,
  labs,
  platformSettings,
  resellers,
  tests,
  users,
  wallets,
} from "../../src/server/db/schema";
import { withPlatform } from "../../src/server/db/tenant";
import {
  approveLabDelete,
  createLab,
  listLabsForUser,
  listPlatformData,
  requestLabDelete,
  updateLab,
} from "../../src/server/platform/labs";
import {
  createPlatformUser,
  createReseller,
} from "../../src/server/platform/resellers";
import { updatePlatformSettings } from "../../src/server/platform/settings";
import { setMailTransportForTests } from "../../src/server/auth/mailer";
import { decryptSecret } from "../../src/server/auth/crypto";

const ROOT = "30000000-0000-4000-8000-000000000001";
const ADMIN = "30000000-0000-4000-8000-000000000002";
const RESELLER_A = "30000000-0000-4000-8000-000000000003";
const RESELLER_B = "30000000-0000-4000-8000-000000000004";
const SELLER_USER_A = "30000000-0000-4000-8000-000000000005";
const SELLER_USER_B = "30000000-0000-4000-8000-000000000006";
const LAB_A = "30000000-0000-4000-8000-000000000007";
const LAB_B = "30000000-0000-4000-8000-000000000008";

describe("platform administration", () => {
  let database: TestDatabase;
  beforeAll(async () => {
    process.env.SESSION_SECRET =
      "test-only-platform-session-secret-thirty-two-characters";
    process.env.ENCRYPTION_KEY = Buffer.alloc(32, 8).toString("base64");
    database = await createTestDatabase();
    setMailTransportForTests(async () => {});
    await withPlatform(async (tx) => {
      await tx.insert(resellers).values([
        {
          id: RESELLER_A,
          name: "Reseller A",
          email: "a@reseller.in",
          costPaise: 200n,
          defaultRatePaise: 600n,
        },
        {
          id: RESELLER_B,
          name: "Reseller B",
          email: "b@reseller.in",
          costPaise: 250n,
          defaultRatePaise: 700n,
        },
      ]);
      await tx.insert(users).values([
        { id: ROOT, email: "super@platform.in", platformRole: "super_admin" },
        { id: ADMIN, email: "admin@platform.in", platformRole: "admin" },
        {
          id: SELLER_USER_A,
          email: "a@reseller.in",
          platformRole: "reseller",
          resellerId: RESELLER_A,
        },
        {
          id: SELLER_USER_B,
          email: "b@reseller.in",
          platformRole: "reseller",
          resellerId: RESELLER_B,
        },
      ]);
      await tx.insert(labs).values([
        { id: LAB_A, name: "A Laboratory", resellerId: RESELLER_A },
        { id: LAB_B, name: "B Laboratory", resellerId: RESELLER_B },
      ]);
      await tx
        .insert(platformSettings)
        .values({ id: 1, defaultRatePaise: 500n, trialCreditPaise: 10000n })
        .onConflictDoUpdate({
          target: platformSettings.id,
          set: { defaultRatePaise: 500n, trialCreditPaise: 10000n },
        });
    });
  });
  afterAll(async () => {
    setMailTransportForTests(null);
    await database?.close();
  });

  it("reseller cannot list another reseller's lab", async () => {
    expect((await listLabsForUser(SELLER_USER_A)).map((lab) => lab.id)).toEqual(
      [LAB_A],
    );
    expect((await listLabsForUser(SELLER_USER_B)).map((lab) => lab.id)).toEqual(
      [LAB_B],
    );
    expect(await listLabsForUser(ADMIN)).toHaveLength(2);
  });

  it("admin delete makes a request; only super admin approves and lab is suspended", async () => {
    const request = await requestLabDelete(
      ADMIN,
      LAB_A,
      "Close duplicate laboratory",
    );
    expect(request.status).toBe("pending");
    await expect(approveLabDelete(ADMIN, request.id)).rejects.toThrow();
    expect((await approveLabDelete(ROOT, request.id)).status).toBe("suspended");
    expect(
      (
        await withPlatform((tx) =>
          tx
            .select()
            .from(deleteRequests)
            .where(eq(deleteRequests.id, request.id)),
        )
      )[0].status,
    ).toBe("approved");
    await expect(updateLab(SELLER_USER_A, LAB_A, { status: "active" })).rejects.toMatchObject({status: 403});
    expect((await updateLab(ADMIN, LAB_A, { status: "active" })).status).toBe("active");
    await expect(updateLab(ADMIN, LAB_A, { status: "suspended" })).rejects.toMatchObject({status: 403});
    const audit = await withPlatform(tx => tx.select().from(auditLog).where(eq(auditLog.entityId, LAB_A)));
    expect(audit).toContainEqual(expect.objectContaining({
      action: "lab.updated", userId: ADMIN,
      details: expect.objectContaining({before: expect.objectContaining({status: "suspended"}), after: expect.objectContaining({status: "active"})}),
    }));
  });

  it("reseller cannot update, delete or reassign another reseller lab", async () => {
    await expect(
      updateLab(SELLER_USER_A, LAB_B, { name: "Stolen" }),
    ).rejects.toThrow();
    await expect(
      requestLabDelete(SELLER_USER_A, LAB_B, "Not owned"),
    ).rejects.toThrow();
    await expect(
      updateLab(SELLER_USER_B, LAB_B, { resellerId: RESELLER_A }),
    ).rejects.toThrow();
    await expect(
      updateLab(SELLER_USER_B, LAB_B, { perTestRatePaise: 1n }),
    ).rejects.toThrow();
  });

  it("admin cannot bypass super-admin delete approval by suspending a lab directly", async () => {
    await expect(
      updateLab(ADMIN, LAB_B, { status: "suspended" }),
    ).rejects.toThrow();
    const [lab] = await withPlatform((tx) =>
      tx.select().from(labs).where(eq(labs.id, LAB_B)),
    );
    expect(lab.status).toBe("active");
  });

  it("createLab credits trial and seeds tests", async () => {
    const lab = await createLab(
      {
        name: "New direct lab",
        ownerEmail: "owner@newlab.in",
        perTestRatePaise: 500n,
        trialCreditPaise: 10000n,
      },
      ROOT,
    );
    expect(lab.inviteDelivery).toBe("sent");
    const result = await withPlatform(async (tx) => ({
      wallet: (
        await tx.select().from(wallets).where(eq(wallets.ownerId, lab.id))
      )[0],
      seeded: await tx.select().from(tests).where(eq(tests.labId, lab.id)),
      owner: (
        await tx.select().from(users).where(eq(users.email, "owner@newlab.in"))
      )[0],
    }));
    expect(result.wallet.balancePaise).toBe(10000n);
    expect(result.seeded.some((test) => test.code === "CBC")).toBe(true);
    expect(result.owner).toMatchObject({
      labId: lab.id,
      labRole: "owner",
      mustChangePassword: true,
    });
  });

  it("reseller creation uses platform-controlled trial and its assigned default rate", async () => {
    await expect(
      createLab(
        {
          name: "Forged trial",
          ownerEmail: "forged@lab.in",
          trialCreditPaise: 99999999n,
        },
        SELLER_USER_B,
      ),
    ).rejects.toThrow();
    await expect(
      createLab(
        {
          name: "Wrong seller",
          ownerEmail: "wrong@lab.in",
          resellerId: RESELLER_A,
        },
        SELLER_USER_B,
      ),
    ).rejects.toThrow();
    const lab = await createLab(
      { name: "Reseller new lab", ownerEmail: "reseller-owner@lab.in" },
      SELLER_USER_B,
    );
    expect(lab).toMatchObject({
      resellerId: RESELLER_B,
      perTestRatePaise: 700n,
    });
    const [wallet] = await withPlatform((tx) =>
      tx.select().from(wallets).where(eq(wallets.ownerId, lab.id)),
    );
    expect(wallet.balancePaise).toBe(10000n);
  });

  it("SMTP failure does not roll back an already created lab", async () => {
    setMailTransportForTests(async () => {
      throw new Error("test delivery unavailable");
    });
    try {
      const lab = await createLab(
        { name: "Delivery pending lab", ownerEmail: "delivery@lab.in" },
        ROOT,
      );
      expect(lab.inviteDelivery).toBe("pending");
      expect(
        (await listLabsForUser(ROOT)).some((entry) => entry.id === lab.id),
      ).toBe(true);
    } finally {
      setMailTransportForTests(async () => {});
    }
  });

  it("platform settings encrypt secrets and only super admin can update them", async () => {
    const input = {
      defaultRatePaise: 550n,
      trialCreditPaise: 12000n,
      gstDetails: { gstin: "TEST-GSTIN" },
      smtp: {
        host: "smtp.example.in",
        port: 587,
        secure: false,
        user: "test-user",
        password: "test-smtp-password",
        from: "noreply@example.in",
      },
      sso: {
        google: {
          issuer: "https://accounts.google.com",
          clientId: "test-client",
          clientSecret: "test-sso-secret",
        },
      },
    };
    await expect(updatePlatformSettings(ADMIN, input)).rejects.toThrow();
    await updatePlatformSettings(ROOT, input);
    const [stored] = await withPlatform((tx) =>
      tx.select().from(platformSettings),
    );
    expect(stored.encryptedSmtp).not.toContain("test-smtp-password");
    expect(stored.encryptedSso).not.toContain("test-sso-secret");
    const visible = await listPlatformData(ROOT, "settings");
    expect(visible.settings).toMatchObject({
      defaultRatePaise: 550n,
      smtpConfigured: true,
      ssoConfigured: ["google"],
    });
    expect(
      JSON.stringify(visible, (_, value) =>
        typeof value === "bigint" ? String(value) : value,
      ),
    ).not.toMatch(
      /encryptedSmtp|encryptedSso|test-smtp-password|test-sso-secret|passwordHash/,
    );
  });

  it("resellers cannot read platform settings, other users, enquiries or unrelated wallets", async () => {
    const visible = await listPlatformData(SELLER_USER_A, "labs");
    expect(visible.labs.every((lab) => lab.resellerId === RESELLER_A)).toBe(
      true,
    );
    expect(
      visible.users.every(
        (u) => !!u.labId && visible.labs.some((l) => l.id === u.labId),
      ),
    ).toBe(true);
    expect(visible.enquiries).toEqual([]);
    expect(visible.settings).toBeNull();
    expect(visible.resellers.every((seller) => seller.id === RESELLER_A)).toBe(
      true,
    );
  });

  it("blank secrets preserve saved values and saving one SSO provider preserves others", async () => {
    await updatePlatformSettings(ROOT, {
      sso: {
        microsoft: {
          issuer: "https://login.microsoftonline.com/organizations/v2.0",
          clientId: "microsoft-client",
          clientSecret: "microsoft-secret",
        },
      },
    });
    await updatePlatformSettings(ROOT, {
      sso: {
        google: {
          issuer: "https://accounts.google.com",
          clientId: "updated-client",
          clientSecret: "",
        },
      },
      smtp: {
        host: "smtp.example.in",
        port: 587,
        secure: false,
        user: "test-user",
        password: "",
        from: "noreply@example.in",
      },
    });
    const [stored] = await withPlatform((tx) =>
      tx.select().from(platformSettings),
    );
    const sso = decryptSecret<
      Record<string, { clientId: string; clientSecret: string }>
    >(stored.encryptedSso!);
    expect(sso.google).toMatchObject({
      clientId: "updated-client",
      clientSecret: "test-sso-secret",
    });
    expect(sso.microsoft.clientSecret).toBe("microsoft-secret");
    expect(
      decryptSecret<{ password: string }>(stored.encryptedSmtp!).password,
    ).toBe("test-smtp-password");
  });

  it("createReseller provisions its wallet and invited user; reseller cannot create another reseller", async () => {
    await expect(
      createReseller(SELLER_USER_A, {
        name: "Forbidden",
        email: "forbidden@reseller.in",
      }),
    ).rejects.toThrow();
    const seller = await createReseller(ROOT, {
      name: "New reseller",
      email: "new@reseller.in",
      phone: "9876543212",
      costPaise: 200n,
      defaultRatePaise: 800n,
    });
    expect(seller.phone).toBe("+91 9876543212");
    const [wallet] = await withPlatform((tx) =>
      tx.select().from(wallets).where(eq(wallets.ownerId, seller.id)),
    );
    expect(wallet).toMatchObject({ ownerType: "reseller", balancePaise: 0n });
    const [user] = await withPlatform((tx) =>
      tx.select().from(users).where(eq(users.email, "new@reseller.in")),
    );
    expect(user).toMatchObject({
      platformRole: "reseller",
      resellerId: seller.id,
      mustChangePassword: true,
    });
  });

  it("only super admin can invite platform users", async () => {
    await expect(
      createPlatformUser(ADMIN, {
        email: "forbidden-admin@platform.in",
        name: "Forbidden",
        platformRole: "admin",
      }),
    ).rejects.toThrow();
    const user = await createPlatformUser(ROOT, {
      email: "new-admin@platform.in",
      name: "New admin",
      platformRole: "admin",
    });
    expect(user).toMatchObject({
      email: "new-admin@platform.in",
      platformRole: "admin",
    });
    expect(user).not.toHaveProperty("passwordHash");
  });
});
