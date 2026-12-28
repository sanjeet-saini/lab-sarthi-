import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { eq, sql } from "drizzle-orm";
import { createTestDatabase, type TestDatabase } from "../helpers/pglite";
import {
  invitations,
  labs,
  loginCodes,
  rateLimits,
  rolePermissions,
  platformSettings,
  sessions,
  users,
} from "../../src/server/db/schema";
import { withLab, withPlatform } from "../../src/server/db/tenant";
import { requestLoginCode, verifyLoginCode } from "../../src/server/auth/codes";
import {
  hashPassword,
  signInWithPassword,
  verifyPassword,
} from "../../src/server/auth/password";
import {
  createSession,
  getSession,
  resolveSession,
  setSessionCookieStoreForTests,
  signOut,
} from "../../src/server/auth/session";
import {
  setMailTransportForTests,
  type MailMessage,
} from "../../src/server/auth/mailer";
import { requirePermissionForUser } from "../../src/server/auth/permissions";
import {
  authenticateVerifiedSsoEmail,
  decryptSecret,
  encryptSecret,
} from "../../src/server/auth/sso";
import {
  acceptInvitation,
  createInvitation,
  updateProfile,
} from "../../src/server/auth/invitations";

const LAB_ID = "20000000-0000-4000-8000-000000000001";
const OWNER_ID = "20000000-0000-4000-8000-000000000002";
const RECEPTION_ID = "20000000-0000-4000-8000-000000000003";
const INVITEE_ID = "20000000-0000-4000-8000-000000000004";
const password = "A long test password 42!";

describe("authentication and authorization", () => {
  let database: TestDatabase;
  const mail: MailMessage[] = [];
  const cookieValues = new Map<string, string>();
  let sequence = 0;
  const ip = () => `192.0.2.${++sequence}`;
  const lastCode = () => {
    const code = mail.at(-1)?.text.match(/\b\d{6}\b/)?.[0];
    if (!code) throw new Error("Expected an emailed six-digit code");
    return code;
  };

  beforeAll(async () => {
    process.env.SESSION_SECRET =
      "test-only-session-secret-with-at-least-thirty-two-characters";
    process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
    database = await createTestDatabase();
    setMailTransportForTests(async (message) => {
      mail.push(message);
    });
    setSessionCookieStoreForTests({
      get: (name) => cookieValues.get(name),
      set: (name, value) => {
        cookieValues.set(name, value);
      },
      delete: (name) => {
        cookieValues.delete(name);
      },
    });
    const passwordHash = await hashPassword(password);
    await withPlatform(async (tx) => {
      await tx
        .insert(labs)
        .values({ id: LAB_ID, name: "Auth Test Laboratory" });
      await tx.insert(users).values([
        {
          id: OWNER_ID,
          labId: LAB_ID,
          labRole: "owner",
          name: "Hemant",
          email: "hemant@example.in",
          phone: "+91 9876543210",
          passwordHash,
        },
        {
          id: RECEPTION_ID,
          labId: LAB_ID,
          labRole: "reception",
          name: "Reception",
          email: "reception@example.in",
          passwordHash,
        },
        {
          id: INVITEE_ID,
          labId: LAB_ID,
          labRole: "technician",
          name: "Invitee",
          email: "invitee@example.in",
          mustChangePassword: true,
        },
      ]);
    });
  });

  beforeEach(async () => {
    mail.length = 0;
    cookieValues.clear();
    await withPlatform(async (tx) => {
      await tx.delete(loginCodes);
      await tx.delete(sessions);
      await tx.execute(sql`delete from rate_limits`);
    });
  });

  afterAll(async () => {
    setMailTransportForTests(null);
    setSessionCookieStoreForTests(null);
    await database?.close();
  });

  it("code login: request returns maskedEmail; wrong code 5 times locks; right code creates session", async () => {
    const address = ip();
    expect(await requestLoginCode("hemant@example.in", address)).toEqual({
      maskedEmail: "your registered email",
    });
    const lockedCode = lastCode();
    for (let attempt = 0; attempt < 5; attempt++) {
      expect(
        await verifyLoginCode(
          "hemant@example.in",
          lockedCode === "000000" ? "111111" : "000000",
          address,
        ),
      ).toBe(false);
    }
    expect(
      await verifyLoginCode("hemant@example.in", lockedCode, address),
    ).toBe(false);
    await requestLoginCode("hemant@example.in", address);
    expect(
      await verifyLoginCode("hemant@example.in", lastCode(), address),
    ).toBe(true);
    expect((await getSession())?.user.id).toBe(OWNER_ID);
    const stored = await withPlatform((tx) => tx.select().from(sessions));
    expect(stored).toHaveLength(1);
    expect([...cookieValues.values()]).not.toContain(stored[0].id);
  });

  it("mobile resolves to email", async () => {
    const address = ip();
    await requestLoginCode("09876543210", address);
    expect(mail[0].to).toBe("hemant@example.in");
    expect(await verifyLoginCode("+91 9876543210", lastCode(), address)).toBe(
      true,
    );
  });

  it("sends mobile OTPs only through MSG91 with generic fallback, expiry, attempts and request limits",async()=>{
    const phone="9876543210", address=ip(), sent:string[]=[];
    const fetchMock=vi.fn(async(url:string,options:RequestInit)=>{
      expect(url).toBe("https://control.msg91.com/api/v5/whatsapp/whatsapp-outbound-message/bulk/");
      const recipient=JSON.parse(String(options.body)).payload.template.to_and_components[0];
      expect(recipient.to).toEqual(["919876543210"]);sent.push(recipient.components.body_1.value);
      return Response.json({type:"success"});
    });
    vi.stubGlobal("fetch",fetchMock);
    try{
      const missing=await requestLoginCode(phone,address,"whatsapp");expect(fetchMock).not.toHaveBeenCalled();
      await withPlatform(tx=>tx.update(platformSettings).set({msg91Whatsapp:encryptSecret({key:"test-only",number:"+91 9987654321",name:"auth_code",namespace:"test",language:"en"})}));
      await expect(requestLoginCode("9999999999",ip(),"whatsapp")).rejects.toThrow("mobile number is not registered with us");
      expect(await requestLoginCode(phone,address,"whatsapp")).toEqual(missing);
      expect(sent).toHaveLength(1);expect(sent[0]).toMatch(/^\d{6}$/);
      expect(await verifyLoginCode(phone,sent[0]==="000000"?"000001":"000000",address)).toBe(false);
      expect(await verifyLoginCode(phone,sent[0],address)).toBe(true);
      await requestLoginCode(phone,address,"whatsapp");
      await withPlatform(tx=>tx.update(loginCodes).set({expiresAt:new Date(Date.now()-1)}));
      expect(await verifyLoginCode(phone,sent[1],address)).toBe(false);
      for(let n=0;n<12;n++)await requestLoginCode(phone,address,"whatsapp").catch(error=>expect(error.message).toContain("Too many code requests"));
      expect(sent).toHaveLength(9);expect(mail).toHaveLength(0);
    }finally{vi.unstubAllGlobals();await withPlatform(tx=>tx.update(platformSettings).set({msg91Whatsapp:null}));}
  });

  it("unknown users are told so, without an email", async () => {
    for (const [identifier, message] of [
      ["unknown@example.in", "This email address is not registered with us."],
      ["9999999999", "This mobile number is not registered with us."],
      ["not an address", "Enter a valid email address or 10-digit mobile number."],
    ])
      await expect(requestLoginCode(identifier, ip())).rejects.toMatchObject({
        message,
        status: 422,
      });
    expect(mail).toHaveLength(0);
  });

  it("after 30 unknown entries a day one address gets the same answer as a known account", async () => {
    const address = ip();
    const freshWindow = () =>
      withPlatform((tx) =>
        tx.execute(
          sql`delete from rate_limits where expires_at < now() + interval '1 hour'`,
        ),
      );
    for (let n = 0; n < 30; n++) {
      if (n % 10 === 0) await freshWindow();
      await expect(
        requestLoginCode(`guess${n}@example.in`, address),
      ).rejects.toThrow("not registered");
    }
    await expect(
      requestLoginCode("guess-more@example.in", address),
    ).rejects.toThrow("Too many code requests");
    await freshWindow();
    const unknown = await requestLoginCode("guess-last@example.in", address);
    expect(mail).toHaveLength(0);
    // A colleague behind the same address can still sign in.
    expect(await requestLoginCode("hemant@example.in", address)).toEqual(unknown);
    expect(mail).toHaveLength(1);
    await expect(requestLoginCode("guess@example.in", ip())).rejects.toThrow("not registered");
  });

  it("codes are single use and expire after ten minutes", async () => {
    const address = ip();
    await requestLoginCode("hemant@example.in", address);
    const code = lastCode();
    expect(await verifyLoginCode("hemant@example.in", code, address)).toBe(
      true,
    );
    expect(await verifyLoginCode("hemant@example.in", code, address)).toBe(
      false,
    );
    await requestLoginCode("hemant@example.in", address);
    await withPlatform((tx) =>
      tx.update(loginCodes).set({ expiresAt: new Date(Date.now() - 1) }),
    );
    expect(
      await verifyLoginCode("hemant@example.in", lastCode(), address),
    ).toBe(false);
  });

  it("a code can be consumed only once under concurrent verification", async () => {
    const address = ip();
    await requestLoginCode("hemant@example.in", address);
    const outcomes = await Promise.all([
      verifyLoginCode("hemant@example.in", lastCode(), address),
      verifyLoginCode("hemant@example.in", lastCode(), address),
    ]);
    expect(outcomes.filter(Boolean)).toHaveLength(1);
  });

  it("passwords use argon2 and invalid credentials return null", async () => {
    const hash = await hashPassword(password);
    expect(hash).toMatch(/^\$argon2id\$/);
    expect(await verifyPassword(hash, password)).toBe(true);
    expect(
      await signInWithPassword("hemant@example.in", password, ip()),
    ).toMatchObject({ id: OWNER_ID });
    expect(
      await signInWithPassword("hemant@example.in", "wrong-password", ip()),
    ).toBeNull();
    expect(
      await signInWithPassword("nobody@example.in", password, ip()),
    ).toBeNull();
  });

  it("login rate limits are persisted per IP and identifier", async () => {
    const address = ip();
    for (let attempt = 0; attempt < 10; attempt++) {
      await signInWithPassword("hemant@example.in", "wrong-password", address);
    }
    expect(
      await signInWithPassword("hemant@example.in", password, address),
    ).toBeNull();
    expect(
      await signInWithPassword("hemant@example.in", password, ip()),
    ).toMatchObject({ id: OWNER_ID });
    await withPlatform((tx) =>
      tx.execute(
        sql`update rate_limits set expires_at = now() - interval '1 second'`,
      ),
    );
    expect(
      await signInWithPassword("hemant@example.in", password, address),
    ).toMatchObject({ id: OWNER_ID });
  });

  it("10 successful logins from one IP for 10 users are not blocked", async () => {
    const passwordHash = await hashPassword(password);
    await withPlatform((tx) =>
      tx.insert(users).values(
        Array.from({ length: 10 }, (_, index) => ({
          labId: LAB_ID,
          labRole: "reception",
          name: `User ${index}`,
          email: `login-${index}@example.in`,
          passwordHash,
        })),
      ),
    );
    for (let index = 0; index < 10; index++)
      expect(
        await signInWithPassword(
          `login-${index}@example.in`,
          password,
          "192.0.2.100",
        ),
      ).not.toBeNull();
    expect(
      await withPlatform((tx) => tx.select().from(rateLimits)),
    ).toHaveLength(0);
  });

  it("11th wrong password for same identifier+IP is blocked", async () => {
    const address = ip();
    for (let attempt = 0; attempt < 10; attempt++)
      expect(
        await signInWithPassword(
          "hemant@example.in",
          "wrong-password",
          address,
        ),
      ).toBeNull();
    const before = await withPlatform((tx) => tx.select().from(rateLimits));
    expect(
      await signInWithPassword("hemant@example.in", "wrong-password", address),
    ).toBeNull();
    expect(await withPlatform((tx) => tx.select().from(rateLimits))).toEqual(
      before,
    );
  });

  it("successful password and code logins clear only their identifier+IP failure counter", async () => {
    const address = ip();
    for (let attempt = 0; attempt < 9; attempt++)
      await signInWithPassword("hemant@example.in", "wrong-password", address);
    expect(
      await signInWithPassword("hemant@example.in", password, address),
    ).not.toBeNull();
    await signInWithPassword("hemant@example.in", "wrong-password", address);
    await requestLoginCode("hemant@example.in", address);
    expect(
      await verifyLoginCode("hemant@example.in", lastCode(), address),
    ).toBe(true);
    expect(
      await signInWithPassword("hemant@example.in", password, address),
    ).not.toBeNull();
  });

  it("identifier and IP aggregate failure budgets remain independent", async () => {
    for (let attempt = 0; attempt < 20; attempt++)
      await signInWithPassword(
        "hemant@example.in",
        "wrong-password",
        `198.51.100.${attempt}`,
      );
    expect(
      await signInWithPassword("hemant@example.in", password, ip()),
    ).toBeNull();
    for (let attempt = 0; attempt < 100; attempt++)
      await signInWithPassword(
        `missing-${attempt}@example.in`,
        "wrong",
        "203.0.113.10",
      );
    expect(
      await signInWithPassword(
        "reception@example.in",
        password,
        "203.0.113.10",
      ),
    ).toBeNull();
    expect(
      await signInWithPassword("reception@example.in", password, ip()),
    ).not.toBeNull();
  });

  it("login-code responses do not wait for SMTP and delivery errors are logged without account data", async () => {
    let finish!: () => void;
    const delivery = new Promise<void>((resolve) => {
      finish = resolve;
    });
    setMailTransportForTests(() => delivery);
    try {
      const outcome = await Promise.race([
        requestLoginCode("hemant@example.in", ip()).then(() => "responded"),
        new Promise<string>((resolve) =>
          setTimeout(() => resolve("waited for SMTP"), 250),
        ),
      ]);
      expect(outcome).toBe("responded");
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      setMailTransportForTests(async () => {
        throw new Error("private SMTP detail");
      });
      await requestLoginCode("hemant@example.in", ip());
      await vi.waitFor(() => expect(logged).toHaveBeenCalled());
      expect(JSON.stringify(logged.mock.calls)).not.toMatch(
        /private SMTP|hemant@example/,
      );
      logged.mockRestore();
    } finally {
      finish();
      setMailTransportForTests(async (message) => {
        mail.push(message);
      });
    }
  });

  it("sessions are 30-day sliding, expire, and signOut invalidates them", async () => {
    const token = await createSession(OWNER_ID);
    expect(await resolveSession(token)).toMatchObject({
      user: { id: OWNER_ID },
      lab: { id: LAB_ID },
    });
    const row = (await withPlatform((tx) => tx.select().from(sessions)))[0];
    expect(row.expiresAt.getTime() - Date.now()).toBeGreaterThan(29 * 86400000);
    await withPlatform((tx) =>
      tx.update(sessions).set({ expiresAt: new Date(Date.now() - 1) }),
    );
    expect(await resolveSession(token)).toBeNull();
    await requestLoginCode("hemant@example.in", ip());
    expect(await verifyLoginCode("hemant@example.in", lastCode(), ip())).toBe(
      true,
    );
    await signOut();
    expect(await getSession()).toBeNull();
  });

  it("SSO never creates a user and requires a verified email", async () => {
    const before = (await withPlatform((tx) => tx.select().from(users))).length;
    expect(
      await authenticateVerifiedSsoEmail("unknown@example.in", true),
    ).toBeNull();
    expect(
      await authenticateVerifiedSsoEmail("hemant@example.in", false),
    ).toBeNull();
    expect(
      await authenticateVerifiedSsoEmail("hemant@example.in", true),
    ).toMatchObject({ id: OWNER_ID });
    expect((await withPlatform((tx) => tx.select().from(users))).length).toBe(
      before,
    );
  });

  it("reception lacks reviews.approve and role overrides are respected", async () => {
    const reception = (
      await withPlatform((tx) =>
        tx.select().from(users).where(eq(users.id, RECEPTION_ID)),
      )
    )[0];
    await expect(
      withLab(LAB_ID, (tx) =>
        requirePermissionForUser(tx, reception, "reviews.approve"),
      ),
    ).rejects.toThrow();
    await withLab(LAB_ID, async (tx) => {
      await requirePermissionForUser(tx, reception, "patients.register");
      await tx
        .insert(rolePermissions)
        .values({
          labId: LAB_ID,
          role: "reception",
          permission: "patients.register",
          enabled: false,
        });
    });
    await expect(
      withLab(LAB_ID, (tx) =>
        requirePermissionForUser(tx, reception, "patients.register"),
      ),
    ).rejects.toThrow();
  });

  it("secrets are authenticated encrypted values, not plaintext", () => {
    const encrypted = encryptSecret({ clientSecret: "test-secret" });
    expect(encrypted).not.toContain("test-secret");
    expect(decryptSecret(encrypted)).toEqual({ clientSecret: "test-secret" });
    expect(() => decryptSecret(encrypted.slice(0, -3) + "xxx")).toThrow();
  });

  it("invite lasts seven days, is single use, and validates the mobile", async () => {
    const token = await createInvitation(INVITEE_ID, false);
    const row = (await withPlatform((tx) => tx.select().from(invitations)))[0];
    expect(row.expiresAt.getTime() - Date.now()).toBeGreaterThan(6 * 86400000);
    await expect(
      acceptInvitation(token, {
        name: "New technician",
        phone: "123",
        password,
      }),
    ).rejects.toThrow();
    const user = await acceptInvitation(token, {
      name: "New technician",
      phone: "9876543211",
      password,
    });
    expect(user).toMatchObject({
      phone: "+91 9876543211",
      mustChangePassword: false,
    });
    await expect(
      acceptInvitation(token, { name: "Again", phone: "9876543211", password }),
    ).rejects.toThrow();
  });

  it("profile validates phone and requires current password for password change", async () => {
    await expect(
      updateProfile(OWNER_ID, { name: "Hemant", phone: "5876543210" }),
    ).rejects.toThrow();
    await expect(
      updateProfile(OWNER_ID, {
        name: "Hemant",
        phone: "9876543210",
        password: "A different long password 99!",
        currentPassword: "wrong",
      }),
    ).rejects.toThrow();
    expect(
      await updateProfile(OWNER_ID, {
        name: "Hemant Kumar",
        phone: "9876543210",
      }),
    ).toMatchObject({ name: "Hemant Kumar", phone: "+91 9876543210" });
  });
});
