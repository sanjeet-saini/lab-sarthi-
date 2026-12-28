import { and, eq, isNotNull, inArray } from "drizzle-orm";
import {
  users,
  platformRoles,
  sessions,
  invitations,
  loginCodes,
  auditLog,
  type User,
} from "../db/schema";
import { withPlatform, type Tx } from "../db/tenant";
import { platformActor, validatedEmail, validatedName } from "./labs";
import { AuthError } from "../auth/permissions";
import { normalizeIndianMobile } from "@/lib/phone";
import {
  allPlatformPermissions,
  builtinGrants,
  hasPlatformPermission,
} from "@/lib/platform-permissions";
import { PublicError } from "../http-error";

export function mayManage(actor: User, target: User) {
  if (actor.platformRole === "super_admin") return true;
  if (
    target.platformRole === "super_admin" ||
    (target.platformRole === "reseller" &&
      !hasPlatformPermission(actor, "resellers.edit"))
  )
    return false;
  return (
    target.platformRole === "custom"
      ? target.platformGrants
      : (builtinGrants[target.platformRole ?? ""] ?? [])
  ).every((p) => actor.platformGrants.includes(p));
}
export async function selectRole(tx: Tx, actor: User, value: string) {
  if (value === "super_admin" && actor.platformRole !== "super_admin")
    throw new AuthError();
  if (["admin", "super_admin", "reseller"].includes(value)) {
    if (
      actor.platformRole !== "super_admin" &&
      !builtinGrants[value].every((p) => actor.platformGrants.includes(p))
    )
      throw new AuthError();
    return { platformRole: value, customRoleId: null };
  }
  if (!/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(value))
    throw new PublicError("Choose a valid platform role");
  const [role] = await tx
    .select()
    .from(platformRoles)
    .where(eq(platformRoles.id, value))
    .for("share");
  if (!role) throw new PublicError("Choose a valid platform role");
  if (
    actor.platformRole !== "super_admin" &&
    !role.permissions.every((p) => actor.platformGrants.includes(p))
  )
    throw new AuthError();
  return { platformRole: "custom", customRoleId: role.id };
}
const safe = (u: User) => ({
  name: u.name,
  email: u.email,
  phone: u.phone,
  role: u.customRoleId ?? u.platformRole,
  status: u.platformStatus,
  until: u.suspensionUntil?.toISOString(),
});
export async function changePlatformUser(
  actorId: string,
  id: string,
  operation: string,
  b: Record<string, string>,
) {
  return withPlatform(async (tx) => {
    const actor = await platformActor(
      tx,
      actorId,
      undefined,
      "platform-users.manage",
    );
    const roots = await tx
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.platformRole, "super_admin"), eq(users.active, true)))
      .orderBy(users.id)
      .for("update");
    const [target] = await tx
      .select()
      .from(users)
      .where(and(eq(users.id, id), isNotNull(users.platformRole)))
      .for("update");
    if (!target || target.platformStatus === "deleted")
      throw new PublicError("Platform user not found", 404);
    if (!mayManage(actor, target)) throw new AuthError();
    let patch: Partial<typeof users.$inferInsert> = {};
    if (operation === "edit") {
      const role = await selectRole(tx, actor, b.role);
      if ((target.resellerId !== null) !== (role.platformRole === "reseller"))
        throw new PublicError("Reseller users stay linked to their reseller");
      const phone = b.phone?.trim() ? normalizeIndianMobile(b.phone) : null;
      if (b.phone?.trim() && !phone)
        throw new PublicError("Enter a valid Indian mobile number");
      patch = {
        ...role,
        name: validatedName(b.name),
        email: validatedEmail(b.email),
        phone,
      };
    } else if (operation === "enable")
      patch = { active: true, platformStatus: "active", suspensionUntil: null };
    else if (["suspend", "disable", "delete"].includes(operation)) {
      if (
        operation === "delete" &&
        (actor.platformRole !== "super_admin" || b.confirm !== target.email)
      )
        throw new PublicError(
          "Super Admin must confirm by typing the email",
          403,
        );
      if (
        operation === "suspend" &&
        (!b.reason?.trim() || b.reason.length > 1000)
      )
        throw new PublicError("Give a suspension reason");
      const until =
        operation === "suspend" && b.until
          ? new Date(
              /^\d{4}-\d{2}-\d{2}$/.test(b.until)
                ? b.until + "T00:00:00+05:30"
                : b.until,
            )
          : null;
      if (until && (!Number.isFinite(until.getTime()) || until <= new Date()))
        throw new PublicError("Choose a future suspension end date");
      patch = {
        active: false,
        platformStatus: {
          suspend: "suspended",
          disable: "disabled",
          delete: "deleted",
        }[operation],
        suspensionUntil: until,
      };
    } else throw new PublicError("Unknown user action");
    if (
      patch.active === false ||
      (patch.platformRole &&
        (patch.platformRole !== target.platformRole ||
          patch.customRoleId !== target.customRoleId))
    ) {
      if (target.id === actor.id)
        throw new PublicError("You cannot demote or deactivate yourself");
      if (
        target.platformRole === "super_admin" &&
        target.active &&
        roots.length <= 1
      )
        throw new PublicError("Keep at least one active Super Admin");
    }
    const [updated] = await tx
      .update(users)
      .set(patch)
      .where(eq(users.id, target.id))
      .returning();
    if (
      updated.email !== target.email ||
      !updated.active ||
      updated.customRoleId !== target.customRoleId ||
      updated.platformRole !== target.platformRole
    ) {
      await tx.delete(sessions).where(eq(sessions.userId, id));
      await tx
        .update(invitations)
        .set({ consumed: true })
        .where(eq(invitations.userId, id));
      await tx
        .update(loginCodes)
        .set({ consumed: true })
        .where(eq(loginCodes.userId, id));
    }
    await tx
      .insert(auditLog)
      .values({
        userId: actorId,
        action: "platform-user." + operation,
        entityId: id,
        details: {
          before: safe(target),
          after: safe(updated),
          reason: b.reason?.trim(),
        },
      });
    return { ok: true };
  });
}
export async function changeRole(
  actorId: string,
  b: {
    id?: string;
    name: string;
    description?: string;
    permissions: unknown;
    remove?: boolean;
    reassign?: string;
  },
) {
  return withPlatform(async (tx) => {
    const actor = await platformActor(tx, actorId, undefined, "roles.manage");
    const [before] = b.id
      ? await tx
          .select()
          .from(platformRoles)
          .where(eq(platformRoles.id, b.id))
          .for("update")
      : [];
    if (b.id && !before) throw new PublicError("Custom role not found", 404);
    if (
      before &&
      (actor.customRoleId === before.id ||
        (actor.platformRole !== "super_admin" &&
          !before.permissions.every((p) => actor.platformGrants.includes(p))))
    )
      throw new AuthError();
    if (b.remove && before) {
      const assigned = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.customRoleId, before.id))
        .for("update");
      if (assigned.length && !b.reassign)
        throw new PublicError(
          "This role is assigned. Choose a replacement role first.",
          409,
        );
      if (assigned.length) {
        if (
          b.reassign === before.id ||
          ["super_admin", "reseller"].includes(b.reassign!)
        )
          throw new PublicError("Choose another role");
        const role = await selectRole(tx, actor, b.reassign!);
        const ids = assigned.map((u) => u.id);
        await tx.update(users).set(role).where(inArray(users.id, ids));
        await tx.delete(sessions).where(inArray(sessions.userId, ids));
      }
      await tx.delete(platformRoles).where(eq(platformRoles.id, before.id));
      await tx
        .insert(auditLog)
        .values({
          userId: actorId,
          entityId: before.id,
          action: "role.delete",
          details: { before, reassignedTo: b.reassign, users: assigned },
        });
    } else {
      const name = validatedName(b.name),
        description = String(b.description ?? "").trim();
      if (
        /^(super[ _]admin|admin|reseller)$/i.test(name) ||
        description.length > 1000
      )
        throw new PublicError(
          "Choose a distinct custom role name and shorter description",
        );
      if (
        !Array.isArray(b.permissions) ||
        b.permissions.some((p) => !allPlatformPermissions.includes(p))
      )
        throw new PublicError("Choose listed permissions");
      if (
        actor.platformRole !== "super_admin" &&
        b.permissions.some(
          (p) => p === "wallets.adjust" || !actor.platformGrants.includes(p),
        )
      )
        throw new AuthError();
      const values = {
        name,
        description,
        permissions: [...new Set<string>(b.permissions)],
      };
      const [after] = before
        ? await tx
            .update(platformRoles)
            .set(values)
            .where(eq(platformRoles.id, before.id))
            .returning()
        : await tx.insert(platformRoles).values(values).returning();
      await tx
        .insert(auditLog)
        .values({
          userId: actorId,
          action: before ? "role.edit" : "role.create",
          entityId: after.id,
          details: { before, after },
        });
    }
    return { ok: true };
  });
}
