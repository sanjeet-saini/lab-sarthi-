import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDatabase, type TestDatabase } from "../helpers/pglite";
import {
  auditLog,
  invitations,
  labSettings,
  labs,
  rolePermissions,
  users,
} from "../../src/server/db/schema";
import { withLab, withPlatform } from "../../src/server/db/tenant";
import { decryptSecret } from "../../src/server/auth/crypto";
import { setMailTransportForTests } from "../../src/server/auth/mailer";
import {
  getSettingsData,
  inviteStaff,
  saveCompanySso,
  saveLabSettings,
  savePrintSettings,
  saveRolePermission,
  saveSignatory,
} from "../../src/server/settings";
import { readLabAsset, validateImageUpload } from "../../src/server/storage";

const LAB_A = "91000000-0000-4000-8000-000000000001";
const LAB_B = "91000000-0000-4000-8000-000000000002";
const OWNER_A = "91000000-0000-4000-8000-000000000003";
const OWNER_B = "91000000-0000-4000-8000-000000000004";
const TECHNICIAN = "91000000-0000-4000-8000-000000000005";

describe("lab settings, staff and assets", () => {
  let database: TestDatabase;
  beforeAll(async () => {
    process.env.SESSION_SECRET =
      "settings-test-session-secret-at-least-32-characters";
    process.env.ENCRYPTION_KEY = Buffer.alloc(32, 11).toString("base64");
    setMailTransportForTests(async () => undefined);
    database = await createTestDatabase();
    await withPlatform(async (tx) => {
      await tx.insert(labs).values([
        { id: LAB_A, name: "Settings lab A" },
        { id: LAB_B, name: "Settings lab B" },
      ]);
      await tx.insert(labSettings).values([{ labId: LAB_A }, { labId: LAB_B }]);
      await tx.insert(users).values([
        {
          id: OWNER_A,
          labId: LAB_A,
          labRole: "owner",
          name: "Owner A",
          email: "settings-owner-a@example.in",
          passwordHash: "never-expose-this-hash",
        },
        {
          id: OWNER_B,
          labId: LAB_B,
          labRole: "owner",
          name: "Owner B",
          email: "settings-owner-b@example.in",
        },
        {
          id: TECHNICIAN,
          labId: LAB_A,
          labRole: "technician",
          name: "Technician",
          email: "settings-tech@example.in",
        },
      ]);
    });
  });
  afterAll(async () => {
    setMailTransportForTests(null);
    await database?.close();
  });

  it("lab info saves validated phone numbers and an audit entry", async () => {
    await saveLabSettings(
      LAB_A,
      {
        name: "A complete lab name",
        phone: "98765 43210",
        phone2: "+919876543211",
        email: "lab-a@example.in",
        address: "Mathura",
        requirePayment: true,
      },
      OWNER_A,
    );
    const data = await getSettingsData(LAB_A, OWNER_A);
    expect(data.lab.name).toBe("A complete lab name");
    expect(data.settings).toMatchObject({
      phone: "+91 9876543210",
      phone2: "+91 9876543211",
      requirePayment: true,
    });
    expect(data.activity).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ action: "settings.lab_saved" }),
      ]),
    );
    await expect(
      saveLabSettings(LAB_A, { phone: "123" }, OWNER_A),
    ).rejects.toThrow();
  });

  it("another tenant and unprivileged staff cannot read or save settings", async () => {
    await expect(getSettingsData(LAB_A, OWNER_B)).rejects.toThrow(
      "Permission denied",
    );
    await expect(
      saveLabSettings(LAB_A, { address: "Forbidden" }, TECHNICIAN),
    ).rejects.toThrow("Permission denied");
  });

  it("print settings accept three templates and reject unsafe margins or image paths", async () => {
    for (const template of ["modern", "classic", "letterhead"] as const) {
      await savePrintSettings(
        LAB_A,
        {
          template,
          topMm: 20,
          bottomMm: 25,
          disclaimer: "Lab-specific disclaimer",
          qr: true,
          barcode: true,
          colours: true,
        },
        OWNER_A,
      );
    }
    await expect(
      savePrintSettings(LAB_A, { topMm: 150 }, OWNER_A),
    ).rejects.toThrow();
    await expect(
      savePrintSettings(
        LAB_A,
        { letterhead: "https://untrusted.example/image.png" },
        OWNER_A,
      ),
    ).rejects.toThrow();
    await expect(
      savePrintSettings(
        LAB_A,
        { logo: `uploads/${LAB_B}/10000000-0000-4000-8000-000000000001.png` },
        OWNER_A,
      ),
    ).rejects.toThrow();
  });

  it("saves Classic paper modes and rejects invalid dimensions or another lab's seal",async()=>{
    const print={footerLines:"Wish you good health",noteText:"Home sample collection",noteColour:"#bc1934",letterheadMode:"space",letterheadHeight:33.5,footerMode:"none",testPages:true,showFlags:false,showPanel:true} as const;
    await savePrintSettings(LAB_A,print,OWNER_A);
    expect((await getSettingsData(LAB_A,OWNER_A,"print")).settings.print).toMatchObject(print);
    await expect(savePrintSettings(LAB_A,{noteColour:"red;display:none"},OWNER_A)).rejects.toThrow();
    await expect(savePrintSettings(LAB_A,{footerHeight:56},OWNER_A)).rejects.toThrow();
    await expect(savePrintSettings(LAB_A,{accreditationLogo:`uploads/${LAB_B}/other.png`},OWNER_A)).rejects.toThrow();
  });
  it("Bill of Supply is an explicit saved patient-receipt option", async () => {
    await savePrintSettings(LAB_A, { billOfSupply: true }, OWNER_A);
    expect(
      (await getSettingsData(LAB_A, OWNER_A, "print")).settings.print
        .billOfSupply,
    ).toBe(true);
    await savePrintSettings(LAB_A, { billOfSupply: false }, OWNER_A);
    expect(
      (await getSettingsData(LAB_A, OWNER_A, "print")).settings.print
        .billOfSupply,
    ).toBe(false);
    await expect(
      savePrintSettings(
        LAB_A,
        { billOfSupply: "true" as unknown as boolean },
        OWNER_A,
      ),
    ).rejects.toThrow();
  });

  it("signatories require a name, stay within this lab and are limited to four", async () => {
    await expect(
      saveSignatory(LAB_A, { name: " " }, OWNER_A),
    ).rejects.toThrow();
    await expect(
      saveSignatory(LAB_A, { name: "Wrong staff", userId: OWNER_B }, OWNER_A),
    ).rejects.toThrow();
    for (let index = 0; index < 4; index++)
      await saveSignatory(
        LAB_A,
        {
          name: `Signatory ${index}`,
          qualification: "MD",
          ...(index === 0 ? { userId: OWNER_A } : {}),
          alwaysPrint: index > 0,
        },
        OWNER_A,
      );
    await expect(
      saveSignatory(LAB_A, { name: "Fifth signatory" }, OWNER_A),
    ).rejects.toThrow(/four|4/i);
  });

  it("staff invitation creates a seven-day invitation and never exposes hashes or tokens", async () => {
    const staff = await inviteStaff(
      LAB_A,
      {
        name: "New pathologist",
        email: "new-pathologist@example.in",
        phone: "09876543212",
        labRole: "pathologist",
      },
      OWNER_A,
    );
    expect(staff).toMatchObject({
      name: "New pathologist",
      phone: "+91 9876543212",
      labRole: "pathologist",
      inviteDelivery: "sent",
    });
    expect(JSON.stringify(staff)).not.toMatch(
      /passwordHash|password_hash|token|digest/,
    );
    const tokens = await withPlatform((tx) =>
      tx.select().from(invitations).where(eq(invitations.userId, staff.id)),
    );
    expect(tokens).toHaveLength(1);
    expect(tokens[0].expiresAt.getTime() - Date.now()).toBeGreaterThan(
      6 * 86_400_000,
    );
    await expect(
      inviteStaff(
        LAB_A,
        {
          name: "Duplicate",
          email: "new-pathologist@example.in",
          labRole: "technician",
        },
        OWNER_A,
      ),
    ).rejects.toThrow();
    const data = await getSettingsData(LAB_A, OWNER_A, "staff");
    expect(JSON.stringify(data)).not.toContain("never-expose-this-hash");
    expect(data.staff).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: staff.id })]),
    );
  });

  it("role permission toggles are lab scoped and require an owner", async () => {
    await saveRolePermission(
      LAB_A,
      { role: "technician", permission: "wallet.view", enabled: true },
      OWNER_A,
    );
    expect(
      await withLab(LAB_A, (tx) => tx.select().from(rolePermissions)),
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ permission: "wallet.view", enabled: true }),
      ]),
    );
    expect(
      await withLab(LAB_B, (tx) => tx.select().from(rolePermissions)),
    ).toEqual([]);
    await expect(
      saveRolePermission(
        LAB_A,
        { role: "owner", permission: "users.manage", enabled: false },
        OWNER_A,
      ),
    ).rejects.toThrow();
    await expect(
      saveRolePermission(
        LAB_A,
        { role: "technician", permission: "users.manage", enabled: true },
        TECHNICIAN,
      ),
    ).rejects.toThrow("Permission denied");
  });

  it("company SSO secrets are encrypted, blank secret preserves it and domain is unique", async () => {
    await saveCompanySso(
      LAB_A,
      {
        domain: "lab-a.example.in",
        issuer: "https://identity.example.in",
        clientId: "lab-a-client",
        clientSecret: "a-private-client-secret",
      },
      OWNER_A,
    );
    await saveCompanySso(
      LAB_A,
      {
        domain: "lab-a.example.in",
        issuer: "https://identity.example.in",
        clientId: "lab-a-client-new",
        clientSecret: "",
      },
      OWNER_A,
    );
    const [row] = await withLab(LAB_A, (tx) => tx.select().from(labSettings));
    expect(row.encryptedOidc).not.toContain("a-private-client-secret");
    expect(decryptSecret(row.encryptedOidc!)).toMatchObject({
      clientId: "lab-a-client-new",
      clientSecret: "a-private-client-secret",
    });
    await expect(
      saveCompanySso(
        LAB_B,
        {
          domain: "lab-a.example.in",
          issuer: "https://identity.example.in",
          clientId: "other",
          clientSecret: "other",
        },
        OWNER_B,
      ),
    ).rejects.toThrow();
    const data = await getSettingsData(LAB_A, OWNER_A);
    expect(data.companySsoConfigured).toBe(true);
    expect(JSON.stringify(data)).not.toContain("a-private-client-secret");
    expect(JSON.stringify(data)).not.toContain("encryptedOidc");
  });

  it("uploads validate image content, MIME and size; asset reads reject traversal and other labs", async () => {
    const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]);
    expect(validateImageUpload(png, "image/png")).toMatchObject({
      extension: "png",
      mime: "image/png",
    });
    expect(() =>
      validateImageUpload(
        Buffer.from('<svg onload="alert(1)"/>'),
        "image/svg+xml",
      ),
    ).toThrow();
    expect(() => validateImageUpload(png, "image/jpeg")).toThrow();
    expect(() =>
      validateImageUpload(Buffer.alloc(8 * 1024 * 1024 + 1), "image/png"),
    ).toThrow();
    await expect(
      readLabAsset(
        LAB_A,
        `uploads/${LAB_B}/10000000-0000-4000-8000-000000000001.png`,
      ),
    ).rejects.toThrow();
    await expect(
      readLabAsset(LAB_A, `uploads/${LAB_A}/../../anything.png`),
    ).rejects.toThrow();
    const activity = await withLab(LAB_A, (tx) => tx.select().from(auditLog));
    expect(activity.length).toBeGreaterThan(0);
  });
});
