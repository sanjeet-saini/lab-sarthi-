import { auditLog } from "../db/schema";
import { selectRole } from "./people";
import { eq } from "drizzle-orm";
import { normalizeIndianMobile } from "../../lib/phone";
import { platformSettings, resellers, users, wallets } from "../db/schema";
import { withPlatform } from "../db/tenant";
import { PublicError } from "../http-error";
import { AuthError } from "../auth/permissions";
import {
  createInvitationInTransaction,
  sendInvitationEmail,
} from "../auth/invitations";
import {
  platformActor,
  validatedEmail,
  validatedMoney,
  validatedName,
} from "./labs";

export type CreateResellerInput = {
  name: string;
  email: string;
  phone?: string;
  costPaise?: bigint;
  defaultRatePaise?: bigint;
};
export async function createReseller(
  userId: string,
  input: CreateResellerInput,
) {
  const name = validatedName(input.name);
  const email = validatedEmail(input.email);
  const phone = input.phone ? normalizeIndianMobile(input.phone) : null;
  if (input.phone && !phone)
    throw new PublicError("Enter a valid Indian mobile number");
  const result = await withPlatform(async (tx) => {
    const actor = await platformActor(
      tx,
      userId,
      undefined,
      "resellers.create",
    );
    if (
      actor.platformRole !== "super_admin" &&
      (input.costPaise !== undefined || input.defaultRatePaise !== undefined)
    )
      throw new AuthError("Only the platform owner can set reseller rates");
    const [existing] = await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
    if (existing)
      throw new PublicError("This email already belongs to an account");
    const [settings] = await tx
      .select()
      .from(platformSettings)
      .where(eq(platformSettings.id, 1));
    const costPaise = validatedMoney(
      input.costPaise ?? settings?.defaultRatePaise ?? 0n,
    );
    const defaultRatePaise = validatedMoney(
      input.defaultRatePaise ?? settings?.defaultRatePaise ?? 0n,
    );
    if (defaultRatePaise < costPaise)
      throw new PublicError(
        "The default selling rate must cover the reseller cost",
      );
    const [reseller] = await tx
      .insert(resellers)
      .values({ name, email, phone, costPaise, defaultRatePaise })
      .returning();
    await tx.insert(wallets).values({
      ownerType: "reseller",
      ownerId: reseller.id,
      balancePaise: 0n,
    });
    const [account] = await tx
      .insert(users)
      .values({
        name,
        email,
        phone,
        platformRole: "reseller",
        resellerId: reseller.id,
        mustChangePassword: true,
      })
      .returning();
    const token = await createInvitationInTransaction(tx, account.id);
    return { reseller, token };
  });
  let inviteDelivery: "sent" | "pending" = "sent";
  try {
    await sendInvitationEmail(email, result.token);
  } catch {
    inviteDelivery = "pending";
  }
  return { ...result.reseller, inviteDelivery };
}

export type CreatePlatformUserInput = {
  name: string;
  email: string;
  phone?: string;
  platformRole: string;
  resellerId?: string;
};
export async function createPlatformUser(
  userId: string,
  input: CreatePlatformUserInput,
) {
  const name = validatedName(input.name);
  const email = validatedEmail(input.email);
  const phone = input.phone ? normalizeIndianMobile(input.phone) : null;
  if (input.phone && !phone)
    throw new PublicError("Enter a valid Indian mobile number");

  const result = await withPlatform(async (tx) => {
    const actor = await platformActor(
      tx,
      userId,
      undefined,
      "platform-users.manage",
    );
    const role = await selectRole(tx, actor, input.platformRole);
    if (input.platformRole === "reseller") {
      if (!input.resellerId) throw new PublicError("Choose a reseller");
      const [reseller] = await tx
        .select()
        .from(resellers)
        .where(eq(resellers.id, input.resellerId))
        .limit(1);
      if (!reseller || reseller.status !== "active")
        throw new PublicError("Choose an active reseller");
    }
    const [existing] = await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
    if (existing)
      throw new PublicError("This email already belongs to an account");
    const [account] = await tx
      .insert(users)
      .values({
        name,
        email,
        phone,
        ...role,
        resellerId: input.platformRole === "reseller" ? input.resellerId : null,
        mustChangePassword: true,
      })
      .returning();
    const token = await createInvitationInTransaction(tx, account.id);
    await tx
      .insert(auditLog)
      .values({
        userId,
        action: "platform-user.create",
        entityId: account.id,
        details: {
          after: {
            email: account.email,
            role: role.customRoleId ?? role.platformRole,
          },
        },
      });
    const { passwordHash: _passwordHash, ...safeUser } = account;
    return { safeUser, token };
  });
  let inviteDelivery: "sent" | "pending" = "sent";
  try {
    await sendInvitationEmail(email, result.token);
  } catch {
    inviteDelivery = "pending";
  }
  return { ...result.safeUser, inviteDelivery };
}

export async function editReseller(
  actorId: string,
  id: string,
  input: { name: string; phone?: string; buySlabs?: unknown },
) {
  return withPlatform(async (tx) => {
    await platformActor(tx, actorId, undefined, "resellers.edit");
    const name = validatedName(input.name);
    const phone = input.phone?.trim()
      ? normalizeIndianMobile(input.phone)
      : null;
    if (input.phone?.trim() && !phone)
      throw new PublicError("Enter a valid Indian mobile number");
    const [before] = await tx
      .select({ name: resellers.name, phone: resellers.phone })
      .from(resellers)
      .where(eq(resellers.id, id))
      .for("update");
    if (!before) throw new PublicError("Reseller not found", 404);
    if (input.buySlabs !== undefined) {
      const { saveResellerPricingInTx } = await import("./pricing");
      await saveResellerPricingInTx(tx, actorId, id, "buy", input.buySlabs);
    }
    await tx.update(resellers).set({ name, phone }).where(eq(resellers.id, id));
    await tx
      .insert(auditLog)
      .values({
        userId: actorId,
        entityId: id,
        action: "reseller.edit",
        details: { before, after: { name, phone } },
      });
    return { ok: true };
  });
}
