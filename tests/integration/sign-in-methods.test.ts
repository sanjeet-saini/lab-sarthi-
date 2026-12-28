import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { NextRequest } from "next/server";
import { eq, sql } from "drizzle-orm";
import { createTestDatabase, type TestDatabase } from "../helpers/pglite";
import {
  labs,
  labSettings,
  loginCodes,
  platformRoles,
  platformSettings,
  resellers,
  sessions,
  users,
} from "../../src/server/db/schema";
import { withPlatform } from "../../src/server/db/tenant";
import { encryptSecret, signInOptions } from "../../src/server/auth/sso";
import { hashPassword } from "../../src/server/auth/password";
import { setMailTransportForTests } from "../../src/server/auth/mailer";
import { updatePlatformSettings } from "../../src/server/platform/settings";
import { saveCompanySso } from "../../src/server/settings";

const network = vi.hoisted(() => ({ json: vi.fn(), validate: vi.fn() }));
vi.mock("../../src/server/auth/oidc-http", () => ({
  createIdentityClient: () => network,
}));
const jar = vi.hoisted(() => new Map<string, string>());
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      jar.has(name) ? { name, value: jar.get(name)! } : undefined,
    has: (name: string) => jar.has(name),
    set: (a: string | { name: string; value: string }, value?: string) =>
      typeof a === "string" ? jar.set(a, value!) : jar.set(a.name, a.value),
    delete: (a: string | { name: string }) =>
      jar.delete(typeof a === "string" ? a : a.name),
  }),
}));
import { POST as authPost } from "../../src/app/api/auth/route";
import { POST as signupPost } from "../../src/app/api/signup/route";
import { GET as callback } from "../../src/app/auth/[provider]/callback/route";
import { GET as start } from "../../src/app/auth/[provider]/redirect/route";

const APP = "https://app.labsarthi.test";
const PASSWORD = "fixture password for tests 42";
const id = (n: number) => `94000000-0000-4000-8000-00000000000${n}`;
const LAB_A = id(1), LAB_B = id(2), OWNER_A = id(3), OWNER_B = id(4);
const ROOT = id(5), CUSTOM = id(6), RESELLER = id(7);
const fixture = (issuer: string, extra = {}) => ({
  issuer,
  clientId: "fixture-client",
  clientSecret: "fixture-secret",
  ...extra,
});

describe("all sign-in methods", () => {
  let database: TestDatabase;
  let key: Awaited<ReturnType<typeof generateKeyPair>>;
  let issuer = "";
  let claims: Record<string, unknown> = {};
  const mail: { text: string }[] = [];
  let address = 0;
  const saved = { app: process.env.APP_URL, off: process.env.CAPTCHA_DISABLED };

  beforeAll(async () => {
    process.env.SESSION_SECRET = "fixture-methods-session-secret-32-characters";
    process.env.ENCRYPTION_KEY = Buffer.alloc(32, 9).toString("base64");
    process.env.APP_URL = APP;
    database = await createTestDatabase();
    key = await generateKeyPair("RS256");
    setMailTransportForTests(async (message) => void mail.push(message));
    const passwordHash = await hashPassword(PASSWORD);
    await withPlatform(async (tx) => {
      await tx.insert(labs).values([
        { id: LAB_A, name: "Lab A" },
        { id: LAB_B, name: "Lab B" },
      ]);
      const oidc = (labId: string, domain: string) => ({
        labId,
        oidcDomain: domain,
        oidcStatus: "approved",
        encryptedOidc: encryptSecret(fixture(`https://id.${domain}`)),
      });
      await tx
        .insert(labSettings)
        .values([oidc(LAB_A, "lab-a.example"), oidc(LAB_B, "lab-b.example")]);
      const owner = (userId: string, labId: string, email: string) => ({
        id: userId,
        labId,
        labRole: "owner",
        email,
        passwordHash,
      });
      await tx.insert(users).values([
        owner(OWNER_A, LAB_A, "owner@lab-a.example"),
        owner(OWNER_B, LAB_B, "owner@lab-b.example"),
      ]);
      await tx.insert(resellers).values({
        id: id(8),
        name: "Partner",
        email: "partner@staff.example",
      });
      await tx.insert(platformRoles).values({
        id: id(9),
        name: "Settings",
        permissions: ["settings.view", "settings.edit"],
      });
      await tx.insert(users).values([
        { id: ROOT, platformRole: "super_admin", email: "root@staff.example" },
        {
          id: CUSTOM,
          platformRole: "custom",
          customRoleId: id(9),
          platformGrants: ["settings.view", "settings.edit"],
          email: "settings@staff.example",
        },
        {
          id: RESELLER,
          platformRole: "reseller",
          resellerId: id(8),
          email: "partner@staff.example",
        },
      ]);
    });
  });
  beforeEach(async () => {
    jar.clear();
    mail.length = 0;
    claims = {};
    delete process.env.CAPTCHA_DISABLED;
    const jwk = await exportJWK(key.publicKey);
    network.json.mockImplementation(async (url: string) => {
      if (url.includes("openid-configuration")) {
        issuer = url.replace("/.well-known/openid-configuration", "");
        return {
          issuer,
          authorization_endpoint: `${issuer}/authorize`,
          token_endpoint: `${issuer}/token`,
          jwks_uri: `${issuer}/jwks`,
        };
      }
      if (url.endsWith("/jwks"))
        return { keys: [{ ...jwk, kid: "k", alg: "RS256", use: "sig" }] };
      return {
        id_token: await new SignJWT({
          nonce: JSON.parse(lastFlow).nonce,
          ...claims,
        })
          .setProtectedHeader({ alg: "RS256", kid: "k" })
          .setSubject("fixture-subject")
          .setIssuer(issuer)
          .setAudience("fixture-client")
          .setIssuedAt()
          .setExpirationTime("5m")
          .sign(key.privateKey),
      };
    });
    await withPlatform(async (tx) => {
      await tx.delete(loginCodes);
      await tx.delete(sessions);
      await tx.execute(sql`delete from rate_limits`);
      await tx
        .insert(platformSettings)
        .values({ id: 1 })
        .onConflictDoNothing();
      await tx.update(platformSettings).set({ encryptedSso: null });
    });
  });
  afterEach(() => vi.unstubAllGlobals());
  afterAll(async () => {
    setMailTransportForTests(null);
    for (const [name, value] of [
      ["APP_URL", saved.app],
      ["CAPTCHA_DISABLED", saved.off],
    ] as const)
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    await database?.close();
  });

  let lastFlow = "{}";
  const store = (value: unknown) =>
    withPlatform((tx) =>
      tx.update(platformSettings).set({ encryptedSso: encryptSecret(value) }),
    );
  const headers = () => ({
    origin: APP,
    "content-type": "application/json",
    "x-real-ip": `198.51.100.${++address}`,
  });
  const post = (body: unknown, extra = {}) =>
    authPost(
      new NextRequest(`${APP}/api/auth`, {
        method: "POST",
        headers: { ...headers(), ...extra },
        body: JSON.stringify(body),
      }),
    );
  const params = (provider: string) => ({ params: Promise.resolve({ provider }) });
  const begin = async (provider: string) => {
    const response = await start(
      new NextRequest(`${APP}/auth/${provider}/redirect`, { headers: headers() }),
      params(provider),
    );
    lastFlow = jar.get("ls_oidc") ?? "{}";
    return response.headers.get("location")!;
  };
  const company = async (email: string) => {
    const response = await post({ action: "company-sso", identifier: email });
    lastFlow = jar.get("ls_oidc") ?? "{}";
    return response;
  };
  const finish = async (provider: string, query?: string) => {
    const response = await callback(
      new NextRequest(
        `${APP}/auth/${provider}/callback?${query ?? `code=c&state=${JSON.parse(lastFlow).state}`}`,
      ),
      params(provider),
    );
    return response.headers.get("location");
  };
  const signedInUser = async () =>
    (await withPlatform((tx) => tx.select().from(sessions))).map((s) => s.userId);

  it.each([
    ["google", "https://accounts.google.com"],
    ["zoho", "https://accounts.zoho.in"],
  ])("%s signs in an existing account and nobody else", async (provider, url) => {
    await store({ [provider]: fixture(url) });
    const before = (await withPlatform((tx) => tx.select().from(users))).length;
    const target = new URL(await begin(provider));
    expect(target.searchParams.get("code_challenge_method")).toBe("S256");
    expect(target.searchParams.get("redirect_uri")).toBe(
      `${APP}/auth/${provider}/callback`,
    );
    claims = { email: "owner@lab-a.example", email_verified: true };
    expect(await finish(provider)).toBe(`${APP}/`);
    expect(await signedInUser()).toEqual([OWNER_A]);
    for (const refused of [
      { email: "owner@lab-a.example", email_verified: false },
      { email: "owner@lab-a.example" },
      { email: "stranger@lab-a.example", email_verified: true },
    ]) {
      await begin(provider);
      claims = refused;
      expect(await finish(provider)).toBe(`${APP}/login?sso=denied`);
    }
    expect(await signedInUser()).toEqual([OWNER_A]);
    expect((await withPlatform((tx) => tx.select().from(users))).length).toBe(before);
  });

  it("refuses a wrong state, a replay, another provider's return and a changed nonce", async () => {
    await store({
      google: fixture("https://accounts.google.com"),
      zoho: fixture("https://accounts.zoho.in"),
    });
    claims = { email: "owner@lab-a.example", email_verified: true };
    await begin("google");
    expect(await finish("google", `code=c&state=${"x".repeat(43)}`)).toBe(`${APP}/login?sso=failed`);
    expect(await finish("google")).toBe(`${APP}/login?sso=failed`); // Values are single use.
    await begin("google");
    expect(await finish("zoho")).toBe(`${APP}/login?sso=failed`);
    await begin("google");
    claims = { ...claims, nonce: "another-sign-in" };
    expect(await finish("google")).toBe(`${APP}/login?sso=denied`);
    await begin("google");
    expect(await finish("google", "error=access_denied")).toBe(`${APP}/login?sso=cancelled`);
    expect(await signedInUser()).toEqual([]);
  });

  it("ignores a public provider whose issuer is not the real one", async () => {
    await store({ google: fixture("https://attacker.example") });
    expect((await signInOptions()).providers).not.toContain("google");
    expect(await begin("google")).toBe(`${APP}/login?sso=unavailable`);
    await expect(
      updatePlatformSettings(ROOT, {
        sso: { google: fixture("https://attacker.example") },
      }),
    ).rejects.toThrow("does not belong");
    for (const url of [
      "https://accounts.zoho.in.attacker.example",
      "https://login.microsoftonline.com.attacker.example/common/v2.0",
    ])
      await expect(
        updatePlatformSettings(ROOT, {
          sso: { [url.includes("zoho") ? "zoho" : "microsoft"]: fixture(url) },
        }),
      ).rejects.toThrow("does not belong");
  });

  it("one lab's identity service can never open another lab or the platform", async () => {
    expect((await company("owner@lab-a.example")).status).toBe(200);
    claims = { email: "owner@lab-a.example", email_verified: true };
    expect(await finish("company")).toBe(`${APP}/`);
    expect(await signedInUser()).toEqual([OWNER_A]);
    for (const email of ["owner@lab-b.example", "root@staff.example"]) {
      await company("owner@lab-a.example");
      claims = { email, email_verified: true };
      expect(await finish("company")).toBe(`${APP}/login?sso=denied`);
    }
    // Even an account moved to lab B while it keeps lab A's email domain.
    await withPlatform((tx) =>
      tx.update(users).set({ labId: LAB_B }).where(eq(users.id, OWNER_A)),
    );
    await company("owner@lab-a.example");
    claims = { email: "owner@lab-a.example", email_verified: true };
    expect(await finish("company")).toBe(`${APP}/login?sso=denied`);
    await withPlatform((tx) =>
      tx.update(users).set({ labId: LAB_A }).where(eq(users.id, OWNER_A)),
    );
    expect(await signedInUser()).toEqual([OWNER_A]);
  });

  it("staff SSO opens platform staff only and only a Super Admin may set it up", async () => {
    const staff = {
      company: fixture("https://id.staff.example", {
        domains: ["staff.example", "lab-x.example"],
      }),
    };
    await expect(updatePlatformSettings(CUSTOM, { sso: staff })).rejects.toThrow("Super Admin");
    await updatePlatformSettings(ROOT, { sso: staff });
    await expect(
      updatePlatformSettings(CUSTOM, { removeSignIn: "company" }),
    ).rejects.toThrow("Super Admin");
    expect((await signInOptions()).providers).toContain("company");
    await company("root@staff.example");
    claims = { email: "root@staff.example", email_verified: true };
    expect(await finish("company")).toBe(`${APP}/admin`);
    expect(await signedInUser()).toEqual([ROOT]);
    await withPlatform((tx) =>
      tx.update(users).set({ email: "owner@lab-x.example" }).where(eq(users.id, OWNER_B)),
    );
    for (const email of [
      "partner@staff.example",
      "owner@lab-x.example",
      "owner@lab-a.example",
    ]) {
      await company("root@staff.example");
      claims = { email, email_verified: true };
      expect(await finish("company")).toBe(`${APP}/login?sso=denied`);
    }
    await withPlatform((tx) =>
      tx.update(users).set({ email: "owner@lab-b.example" }).where(eq(users.id, OWNER_B)),
    );
    // Staff and lab domains can never overlap, in either order.
    await expect(
      saveCompanySso(
        LAB_A,
        { domain: "staff.example", ...fixture("https://id.lab-a.example") },
        OWNER_A,
      ),
    ).rejects.toThrow("already configured");
    await expect(
      updatePlatformSettings(ROOT, {
        sso: { company: fixture("https://id.staff.example", { domains: ["lab-a.example"] }) },
      }),
    ).rejects.toThrow("already uses");
  });

  it("company sign-in for an unknown domain says so without starting anything", async () => {
    const response = await company("someone@unknown.example");
    expect(response.status).toBe(400);
    expect((await response.json()).error).toContain("not configured");
    expect(jar.has("ls_oidc")).toBe(false);
  });

  it("limits how often one address may start a provider sign-in", async () => {
    await store({ google: fixture("https://accounts.google.com") });
    const go = async () =>
      (
        await start(
          new NextRequest(`${APP}/auth/google/redirect`, {
            headers: { "x-real-ip": "203.0.113.9" },
          }),
          params("google"),
        )
      ).headers.get("location");
    let answers: (string | null)[] = [];
    for (let n = 0; n < 61; n++) answers.push(await go());
    expect(answers[59]).toContain("accounts.google.com");
    expect(answers[60]).toBe(`${APP}/login?sso=unavailable`);
    answers = [];
  });

  it("shows only methods that have their keys", async () => {
    await withPlatform((tx) =>
      tx.update(labSettings).set({ oidcStatus: "pending" }),
    );
    expect(await signInOptions()).toEqual({
      providers: [],
      whatsapp: false,
      captchaSiteKey: null,
    });
    await withPlatform((tx) =>
      tx.update(labSettings).set({ oidcStatus: "approved" }),
    );
    await store({
      google: fixture("https://accounts.google.com"),
      microsoft: { ...fixture("https://login.microsoftonline.com/common/v2.0"), clientSecret: "" },
      captcha: { siteKey: "site-key-only", secretKey: "", minScore: 0.3 },
    });
    expect(await signInOptions()).toEqual({
      providers: ["google", "company"],
      whatsapp: false,
      captchaSiteKey: null,
    });
  });

  describe("security check", () => {
    const verdict = vi.fn();
    const keys = { siteKey: "fixture-site-key", secretKey: "fixture-captcha-secret", minScore: 0.3 };
    // Google's answer names the form the token was made for.
    const good = (action: string) => ({
      success: true,
      action,
      score: 0.9,
      hostname: "app.labsarthi.test",
    });
    beforeEach(async () => {
      await store({ captcha: keys });
      verdict
        .mockReset()
        .mockImplementation(async (body: { response: string }) => good(body.response));
      vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
        expect(url).toBe("https://www.google.com/recaptcha/api/siteverify");
        return Response.json(
          await verdict(Object.fromEntries(init.body as URLSearchParams)),
        );
      });
    });
    const code = (extra = {}) =>
      post({ action: "request-code", identifier: "owner@lab-a.example", channel: "email", ...extra });
    const refusal = "We could not confirm this request. Please try again.";

    it("guards code requests, code checks, passwords and sign-up", async () => {
      const password = (extra = {}) =>
        post({ action: "password", identifier: "owner@lab-a.example", password: PASSWORD, ...extra });
      const signup = () =>
        signupPost(
          new NextRequest(`${APP}/api/signup`, {
            method: "POST",
            headers: headers(),
            body: JSON.stringify({ email: "new@lab-c.example" }),
          }),
        );
      for (const send of [code, password, signup])
        expect(await (await send()).json()).toEqual({ error: refusal });
      expect(verdict).not.toHaveBeenCalled(); // A missing token fails without asking Google.
      expect(mail).toHaveLength(0);
      expect((await code({ captchaToken: "login_code_request" })).status).toBe(200);
      expect(verdict.mock.calls[0][0]).toMatchObject({
        secret: "fixture-captcha-secret",
        response: "login_code_request",
      });
      await vi.waitFor(() => expect(mail).toHaveLength(1));
      const verify = (extra = {}) =>
        post({
          action: "verify-code",
          identifier: "owner@lab-a.example",
          code: mail[0].text.match(/\b\d{6}\b/)![0],
          ...extra,
        });
      // A refused check does not use up the code.
      expect(await (await verify()).json()).toEqual({ error: refusal });
      expect(await signedInUser()).toEqual([]);
      expect(await (await verify({ captchaToken: "login_code_verify" })).json()).toEqual({ redirect: "/" });
      expect(await signedInUser()).toEqual([OWNER_A]);
      jar.clear();
      expect((await password({ captchaToken: "login_password" })).status).toBe(200);
    });
    it.each([
      ["a failed token", { success: false }],
      ["a low score", { score: 0.2 }],
      ["no score", { score: undefined }],
      ["a score that is not a number", { score: "0.9" }],
      ["another form's token", { action: "login_password" }],
      ["another host's token", { hostname: "other.example" }],
    ])("refuses %s, without a code or a puzzle", async (_name, change) => {
      verdict.mockResolvedValue({ ...good("login_code_request"), ...change });
      const response = await code({ captchaToken: "x" });
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: refusal });
      expect(mail).toHaveLength(0);
    });
    it("logs the score, never the token or the keys", async () => {
      const log = vi.spyOn(console, "info").mockImplementation(() => {});
      await code({ captchaToken: "login_code_request" });
      expect(log.mock.calls).toEqual([
        ["Security check", { action: "login_code_request", score: 0.9, result: "pass" }],
      ]);
      log.mockRestore();
    });
    it("stays closed when Google is down, with a documented way back in", async () => {
      verdict.mockRejectedValue(new Error("offline"));
      const response = await code({ captchaToken: "any" });
      expect(response.status).toBe(503);
      expect((await response.json()).error).toContain("not available right now");
      process.env.CAPTCHA_DISABLED = "1";
      expect((await code()).status).toBe(200);
      expect((await signInOptions()).captchaSiteKey).toBeNull();
    });
    it("without keys the rate limits stand alone", async () => {
      await store({});
      expect((await code()).status).toBe(200);
      expect(verdict).not.toHaveBeenCalled();
    });
    it("says an account is unknown only after the security check", async () => {
      const ask = (extra = {}) =>
        post({
          action: "request-code",
          identifier: "nobody@lab-a.example",
          channel: "email",
          ...extra,
        });
      expect(await (await ask()).json()).toEqual({ error: refusal });
      const checked = await ask({ captchaToken: "login_code_request" });
      expect(checked.status).toBe(422);
      expect((await checked.json()).error).toContain("not registered with us");
      expect(mail).toHaveLength(0);
    });
    it("saves keys only after a real test, keeps a blank secret and can be turned off", async () => {
      const change = (values = {}) =>
        updatePlatformSettings(ROOT, {
          captcha: {
            siteKey: "second-site-key",
            secretKey: "",
            minScore: 0.5,
            token: "settings_check",
            ...values,
          },
        });
      await expect(change({ token: "" })).rejects.toThrow("key test failed");
      await expect(change({ token: "login_password" })).rejects.toThrow("key test failed");
      await expect(change({ minScore: 0 })).rejects.toThrow("minimum score");
      await expect(change({ minScore: NaN })).rejects.toThrow("minimum score");
      expect((await signInOptions()).captchaSiteKey).toBe("fixture-site-key");
      await change();
      expect(verdict).toHaveBeenLastCalledWith(
        expect.objectContaining({ secret: "fixture-captcha-secret" }),
      );
      expect((await signInOptions()).captchaSiteKey).toBe("second-site-key");
      verdict.mockResolvedValue({ ...good("login_code_request"), score: 0.4 });
      expect((await code({ captchaToken: "x" })).status).toBe(400); // The new minimum is 0.5.
      await updatePlatformSettings(ROOT, { removeSignIn: "captcha" });
      expect((await signInOptions()).captchaSiteKey).toBeNull();
    });
  });
});
