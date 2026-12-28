import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { generateKeyPair, exportJWK, SignJWT } from "jose";
import { eq } from "drizzle-orm";
import { createTestDatabase, type TestDatabase } from "../helpers/pglite";
import {
  labs,
  labSettings,
  users,
  platformSettings,
} from "../../src/server/db/schema";
import { withPlatform } from "../../src/server/db/tenant";
import { saveCompanySso } from "../../src/server/settings";
import { approveCompanySso } from "../../src/server/platform/labs";
import {
  beginOidc,
  completeOidc,
  encryptSecret,
  signInOptions,
} from "../../src/server/auth/sso";

const network = vi.hoisted(() => ({ json: vi.fn(), validate: vi.fn() }));
vi.mock("../../src/server/auth/oidc-http", () => ({
  createIdentityClient: () => network,
}));
const LAB = "92000000-0000-4000-8000-000000000001";
const OWNER = "92000000-0000-4000-8000-000000000002";
const ROOT = "92000000-0000-4000-8000-000000000003";
const ADMIN = "92000000-0000-4000-8000-000000000004";
const tenant = "93000000-0000-4000-8000-000000000001";
const issuer = `https://login.microsoftonline.com/${tenant}/v2.0`;
const input = {
  code: "fixture-code",
  state: "s".repeat(40),
  expectedState: "s".repeat(40),
  verifier: "v".repeat(43),
  nonce: "fixture-nonce",
};

describe("SSO provider and company approval rules", () => {
  let database: TestDatabase;
  let key: Awaited<ReturnType<typeof generateKeyPair>>;
  let jwt = "";
  let metadataIssuer = "https://login.microsoftonline.com/{tenantid}/v2.0";
  beforeAll(async () => {
    process.env.SESSION_SECRET =
      "fixture-sso-session-secret-at-least-32-characters";
    process.env.ENCRYPTION_KEY = Buffer.alloc(32, 12).toString("base64");
    database = await createTestDatabase();
    key = await generateKeyPair("RS256");
    await withPlatform(async (tx) => {
      await tx.insert(labs).values({ id: LAB, name: "Company Lab" });
      await tx.insert(labSettings).values({ labId: LAB });
      await tx.insert(users).values([
        {
          id: OWNER,
          labId: LAB,
          labRole: "owner",
          email: "owner@company.example",
        },
        { id: ROOT, platformRole: "super_admin", email: "root@example.in" },
        { id: ADMIN, platformRole: "admin", email: "admin@example.in" },
      ]);
    });
  });
  beforeEach(async () => {
    network.json.mockReset();
    metadataIssuer = "https://login.microsoftonline.com/{tenantid}/v2.0";
    const jwk = await exportJWK(key.publicKey);
    network.json.mockImplementation(async (url: string) => {
      if (url.includes("openid-configuration"))
        return {
          issuer: metadataIssuer,
          authorization_endpoint: "https://login.microsoftonline.com/authorize",
          token_endpoint: "https://login.microsoftonline.com/token",
          jwks_uri: "https://keys.example/jwks",
        };
      if (url.includes("/token")) return { id_token: jwt };
      if (url.endsWith("/jwks"))
        return {
          keys: [{ ...jwk, kid: "fixture-key", alg: "RS256", use: "sig" }],
        };
      throw new Error("Unexpected fixture URL");
    });
    network.validate.mockResolvedValue(new URL("https://identity.example"));
    await withPlatform((tx) =>
      tx.update(platformSettings).set({
        encryptedSso: encryptSecret({
          microsoft: {
            issuer: "https://login.microsoftonline.com/common/v2.0",
            clientId: "fixture-client",
            clientSecret: "fixture-secret",
          },
          google: {
            issuer: "https://accounts.google.com",
            clientId: "fixture-client",
            clientSecret: "fixture-secret",
          },
        }),
      }),
    );
  });
  afterAll(async () => {
    await database?.close();
  });
  async function token(claims: Record<string, unknown>, tokenIssuer = issuer) {
    jwt = await new SignJWT({ nonce: input.nonce, tid: tenant, ...claims })
      .setProtectedHeader({ alg: "RS256", kid: "fixture-key" })
      .setSubject("fixture-subject")
      .setIssuer(tokenIssuer)
      .setAudience("fixture-client")
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(key.privateKey);
  }
  it("Microsoft accepts an existing user whose email domain owner is verified", async () => {
    await token({ email: "owner@company.example", xms_edov: true });
    expect(await completeOidc("microsoft", input)).toMatchObject({
      id: OWNER,
    });
  });
  it.each([
    { email: "owner@company.example" },
    { email: "owner@company.example", xms_edov: false },
    { email: "owner@company.example", email_verified: true },
    { preferred_username: "owner@company.example", xms_edov: true },
  ])("Microsoft refuses an address another tenant could invent: %j", async (claims) => {
    await token(claims);
    expect(await completeOidc("microsoft", input)).toBeNull();
  });
  it("Microsoft validates the signed issuer against the tid claim", async () => {
    await token({
      email: "owner@company.example",
      xms_edov: true,
      tid: "93000000-0000-4000-8000-000000000002",
    });
    await expect(completeOidc("microsoft", input)).rejects.toThrow();
  });
  it("Microsoft rejects non-email usernames, unknown accounts and inactive accounts", async () => {
    const before = (await withPlatform((tx) => tx.select().from(users))).length;
    for (const claims of [
      { email: "not-an-email", xms_edov: true },
      { email: "unknown@company.example", xms_edov: true },
    ]) {
      await token(claims);
      expect(await completeOidc("microsoft", input)).toBeNull();
    }
    await withPlatform((tx) =>
      tx.update(users).set({ active: false }).where(eq(users.id, OWNER)),
    );
    await token({ email: "owner@company.example", xms_edov: true });
    expect(await completeOidc("microsoft", input)).toBeNull();
    await withPlatform((tx) =>
      tx.update(users).set({ active: true }).where(eq(users.id, OWNER)),
    );
    expect((await withPlatform((tx) => tx.select().from(users))).length).toBe(
      before,
    );
  });
  it("other providers still require email_verified", async () => {
    metadataIssuer = "https://accounts.google.com";
    await token({ email: "owner@company.example" }, metadataIssuer);
    expect(await completeOidc("google", input)).toBeNull();
  });
  it("pending domain does not redirect; only Super Admin can approve the reviewed configuration", async () => {
    await saveCompanySso(
      LAB,
      {
        domain: "company.example",
        issuer: "https://identity.example",
        clientId: "company-client",
        clientSecret: "company-secret",
      },
      OWNER,
    );
    const { listPlatformData } = await import("../../src/server/platform/labs");
    const saved = (await listPlatformData(ROOT)).companySso[0];
    expect(saved.status).toBe("pending");
    await expect(beginOidc("company", "owner@company.example")).rejects.toThrow(
      "not configured",
    );
    expect(network.json).not.toHaveBeenCalled();
    expect((await signInOptions()).providers).not.toContain("company");
    await expect(
      approveCompanySso(ADMIN, LAB, saved.domain!, saved.revision),
    ).rejects.toThrow();
    await expect(
      approveCompanySso(OWNER, LAB, saved.domain!, saved.revision),
    ).rejects.toThrow();
    await expect(
      approveCompanySso(ROOT, LAB, saved.domain!, "stale"),
    ).rejects.toThrow();
    await approveCompanySso(ROOT, LAB, saved.domain!, saved.revision);
    metadataIssuer = "https://identity.example";
    expect((await beginOidc("company", "owner@company.example")).url).toContain(
      "/authorize?",
    );
    await saveCompanySso(
      LAB,
      {
        domain: "company.example",
        issuer: "https://identity.example",
        clientId: "changed-client",
      },
      OWNER,
    );
    await expect(beginOidc("company", "owner@company.example")).rejects.toThrow(
      "not configured",
    );
  });
});
