import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { createTestDatabase, type TestDatabase } from "../helpers/pglite";
import {
  invitations,
  labs,
  users,
  type User,
} from "../../src/server/db/schema";
import { withLab, withPlatform } from "../../src/server/db/tenant";
import { requirePermissionForUser } from "../../src/server/auth/permissions";
import {
  acceptInvitation,
  createInvitation,
  updateProfile,
} from "../../src/server/auth/invitations";
import * as passwords from "../../src/server/auth/password";

const LAB_A = "21000000-0000-4000-8000-000000000001";
const LAB_B = "21000000-0000-4000-8000-000000000002";
const OWNER_A = "21000000-0000-4000-8000-000000000003";
const OWNER_B = "21000000-0000-4000-8000-000000000004";
const INVITEE = "21000000-0000-4000-8000-000000000005";
const profile = {
  name: "Invited technician",
  phone: "9876543212",
  password: "A valid long password 42!",
};

describe("authentication boundary regression tests", () => {
  let database: TestDatabase;
  let ownerA: User;
  let ownerB: User;

  beforeAll(async () => {
    process.env.SESSION_SECRET =
      "test-only-auth-security-session-secret-at-least-32-characters";
    database = await createTestDatabase();
    await withPlatform(async (tx) => {
      await tx.insert(labs).values([
        { id: LAB_A, name: "Security Lab A" },
        { id: LAB_B, name: "Security Lab B" },
      ]);
      const seeded = await tx
        .insert(users)
        .values([
          {
            id: OWNER_A,
            labId: LAB_A,
            labRole: "owner",
            name: "Owner A",
            email: "security-owner-a@example.in",
          },
          {
            id: OWNER_B,
            labId: LAB_B,
            labRole: "owner",
            name: "Owner B",
            email: "security-owner-b@example.in",
          },
          {
            id: INVITEE,
            labId: LAB_A,
            labRole: "technician",
            name: "Invitee",
            email: "security-invitee@example.in",
            mustChangePassword: true,
          },
        ])
        .returning();
      ownerA = seeded.find((user) => user.id === OWNER_A)!;
      ownerB = seeded.find((user) => user.id === OWNER_B)!;
    });
  });

  afterEach(() => vi.restoreAllMocks());
  afterAll(async () => {
    await database?.close();
  });

  it("a Lab B owner cannot authorize work inside a Lab A transaction", async () => {
    await expect(
      withLab(LAB_A, (tx) =>
        requirePermissionForUser(tx, ownerB, "reviews.approve"),
      ),
    ).rejects.toThrow("Permission denied");
  });

  it("permission checks require a matching lab context even in the platform path", async () => {
    await expect(
      withPlatform((tx) =>
        requirePermissionForUser(tx, ownerA, "reviews.approve"),
      ),
    ).rejects.toThrow("Permission denied");
  });

  it("a matching active owner retains its permission", async () => {
    await expect(
      withLab(LAB_A, (tx) =>
        requirePermissionForUser(tx, ownerA, "reviews.approve"),
      ),
    ).resolves.toBeUndefined();
  });

  it("an unknown well-formed invitation is rejected before expensive password hashing", async () => {
    const spy = vi.spyOn(passwords, "hashPassword");
    await expect(
      acceptInvitation(randomBytes(32).toString("base64url"), profile),
    ).rejects.toThrow("invalid or expired");
    expect(spy).not.toHaveBeenCalled();
  });

  it("an expired invitation is rejected before expensive password hashing", async () => {
    const token = await createInvitation(INVITEE, false);
    await withPlatform((tx) =>
      tx
        .update(invitations)
        .set({ expiresAt: new Date(Date.now() - 1) })
        .where(eq(invitations.userId, INVITEE)),
    );
    const spy = vi.spyOn(passwords, "hashPassword");
    await expect(acceptInvitation(token, profile)).rejects.toThrow(
      "invalid or expired",
    );
    expect(spy).not.toHaveBeenCalled();
  });

  it("the invitation is checked again after hashing and cannot be consumed twice", async () => {
    const token = await createInvitation(INVITEE, false);
    const realHash = passwords.hashPassword;
    vi.spyOn(passwords, "hashPassword").mockImplementation(async (password) => {
      await withPlatform((tx) =>
        tx
          .update(invitations)
          .set({ consumed: true })
          .where(eq(invitations.userId, INVITEE)),
      );
      return realHash(password);
    });
    await expect(acceptInvitation(token, profile)).rejects.toThrow(
      "invalid or expired",
    );
    const [invitee] = await withPlatform((tx) =>
      tx.select().from(users).where(eq(users.id, INVITEE)),
    );
    expect(invitee.passwordHash).toBeNull();
    expect(invitee.mustChangePassword).toBe(true);
  });

  it("profile password change invalidates a pending invitation so its old token cannot reset credentials", async () => {
    const token = await createInvitation(INVITEE, false);
    const updated = await updateProfile(INVITEE, profile);
    await expect(
      acceptInvitation(token, {
        ...profile,
        password: "An unwanted replacement password 55!",
      }).then(() => true),
    ).rejects.toThrow("invalid or expired");
    const [stored] = await withPlatform((tx) =>
      tx.select().from(users).where(eq(users.id, INVITEE)),
    );
    expect(stored.passwordHash).toBe(updated.passwordHash);
    expect(
      await passwords.verifyPassword(stored.passwordHash!, profile.password),
    ).toBe(true);
  });
});
