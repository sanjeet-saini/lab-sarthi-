import { emails } from "@/server/email/templates";
import { randomBytes } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { normalizeIndianMobile } from "../../lib/phone";
import { invitations, sessions, users } from "../db/schema";
import type { Tx } from "../db/client";
import { withPlatform } from "../db/tenant";
import { PublicError } from "../http-error";
import { tokenDigest } from "./crypto";
import { sendMail, recipientCode } from "./mailer";
import { hashPassword, verifyPassword } from "./password";

export async function createInvitationInTransaction(
  tx: Tx,
  userId: string,
  purpose: "invite" | "reset" = "invite",
): Promise<string> {
  const [user] = await tx
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)
    .for("update");
  if (!user || !user.active)
    throw new PublicError("This account cannot be invited");
  const token = randomBytes(32).toString("base64url");
  await tx
    .update(invitations)
    .set({ consumed: true })
    .where(eq(invitations.userId, userId));
  await tx.insert(invitations).values({
    userId,
    purpose,
    digest: tokenDigest(token),
    expiresAt: new Date(Date.now() + 7 * 86_400_000),
  });
  return token;
}

export async function sendInvitationEmail(
  email: string,
  token: string,
): Promise<void> {
  const code = await withPlatform((tx) => recipientCode(tx, email));
  await sendMail(
    {
      to: email,
      content: emails.invitation(token),
    },
    undefined,
    code,
  );
}

export async function createInvitation(
  userId: string,
  sendEmail = true,
): Promise<string> {
  const result = await withPlatform(async (tx) => {
    const token = await createInvitationInTransaction(tx, userId);
    const [user] = await tx.select().from(users).where(eq(users.id, userId));
    return { token, email: user.email };
  });
  if (sendEmail) await sendInvitationEmail(result.email, result.token);
  return result.token;
}

function validateProfile(input: { name: string; phone: string }) {
  const name = input.name.trim();
  const phone = normalizeIndianMobile(input.phone);
  if (name.length < 2 || name.length > 140)
    throw new PublicError("Enter a name between 2 and 140 characters");
  if (!phone)
    throw new PublicError(
      "Enter a valid 10-digit Indian mobile number starting with 6–9",
    );
  return { name, phone };
}

export async function acceptInvitation(
  token: string,
  input: { name: string; phone: string; password: string },
  purpose: "invite" | "reset" = "invite",
) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token))
    throw new PublicError("This invitation is invalid or expired");
  const profile = purpose === "reset" ? {} : validateProfile(input);
  const digest = tokenDigest(token);
  // Public callers must prove they have a live invitation before Argon2 work.
  // Do not hold a database row lock during hashing; recheck under lock below.
  const exists = await withPlatform(
    async (tx) =>
      (
        await tx
          .select({ id: invitations.id })
          .from(invitations)
          .innerJoin(users, eq(users.id, invitations.userId))
          .where(
            and(
              eq(invitations.digest, digest),
              eq(invitations.purpose, purpose),
              eq(invitations.consumed, false),
              gt(invitations.expiresAt, new Date()),
              eq(users.active, true),
            ),
          )
          .limit(1)
      ).length > 0,
  );
  if (!exists) throw new PublicError("This invitation is invalid or expired");
  const passwordHash = await hashPassword(input.password);
  return withPlatform(async (tx) => {
    const [invite] = await tx
      .select()
      .from(invitations)
      .where(eq(invitations.digest, digest))
      .limit(1)
      .for("update");
    if (
      !invite ||
      invite.purpose !== purpose ||
      invite.consumed ||
      invite.expiresAt <= new Date()
    )
      throw new PublicError("This invitation is invalid or expired");
    const [user] = await tx
      .select()
      .from(users)
      .where(and(eq(users.id, invite.userId), eq(users.active, true)))
      .limit(1);
    if (!user) throw new PublicError("This invitation is invalid or expired");
    await tx
      .update(invitations)
      .set({ consumed: true })
      .where(eq(invitations.id, invite.id));
    const [updated] = await tx
      .update(users)
      .set({ ...profile, passwordHash, mustChangePassword: false })
      .where(eq(users.id, user.id))
      .returning();
    await tx.delete(sessions).where(eq(sessions.userId, user.id));
    return updated;
  });
}

export async function updateProfile(
  userId: string,
  input: {
    name: string;
    phone: string;
    password?: string;
    currentPassword?: string;
  },
) {
  const profile = validateProfile(input);
  const user = await withPlatform(
    async (tx) =>
      (
        await tx
          .select()
          .from(users)
          .where(and(eq(users.id, userId), eq(users.active, true)))
          .limit(1)
      )[0],
  );
  if (!user) throw new PublicError("Sign in to continue", 401);
  if (user.mustChangePassword && !input.password)
    throw new PublicError("Set a new password to continue");
  if (
    input.password &&
    !user.mustChangePassword &&
    user.passwordHash &&
    !(await verifyPassword(user.passwordHash, input.currentPassword ?? ""))
  ) {
    throw new PublicError("Your current password is incorrect");
  }
  const passwordHash = input.password
    ? await hashPassword(input.password)
    : undefined;
  return withPlatform(async (tx) => {
    const [updated] = await tx
      .update(users)
      .set({
        ...profile,
        ...(passwordHash ? { passwordHash, mustChangePassword: false } : {}),
      })
      .where(eq(users.id, userId))
      .returning();
    if (passwordHash) {
      await tx.delete(sessions).where(eq(sessions.userId, userId));
      await tx
        .update(invitations)
        .set({ consumed: true })
        .where(eq(invitations.userId, userId));
    }
    return updated;
  });
}
