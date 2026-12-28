import { and, eq, sql } from "drizzle-orm";
import { rolePermissions, type User } from "../db/schema";
import type { Tx } from "../db/client";
import { PublicError } from "../http-error";

export const ALL_PERMISSIONS = [
  "patients.view",
  "patients.register",
  "patients.edit",
  "samples.collect",
  "test-results.enter",
  "reviews.approve",
  "reports.view",
  "reports.send",
  "audit.view",
  "invoices.manage",
  "doctors.manage",
  "workflow.manage",
  "wallet.view",
  "tests.manage",
  "analytics.view",
  "users.manage",
  "settings.manage",
] as const;
export type Permission = (typeof ALL_PERMISSIONS)[number];
export type PlatformRole = "super_admin" | "admin" | "reseller" | "custom";
export const DEFAULT_PERMISSIONS: Record<string, readonly Permission[]> = {
  owner: ALL_PERMISSIONS,
  reception: [
    "patients.view",
    "patients.register",
    "patients.edit",
    "samples.collect",
    "reports.view",
    "reports.send",
    "invoices.manage",
    "doctors.manage",
    "workflow.manage",
    "wallet.view",
  ],
  technician: [
    "patients.view",
    "samples.collect",
    "test-results.enter",
    "reports.view",
    "workflow.manage",
  ],
  pathologist: [
    "patients.view",
    "test-results.enter",
    "reviews.approve",
    "reports.view",
    "reports.send",
    "tests.manage",
    "workflow.manage",
  ],
};

export class AuthError extends PublicError {
  constructor(message = "Permission denied", status = 403) {
    super(message, status);
    this.name = "AuthError";
  }
}

export async function requirePermissionForUser(
  tx: Tx,
  user: User,
  permission: Permission,
): Promise<void> {
  if (
    !user.active ||
    !user.labId ||
    !user.labRole ||
    !ALL_PERMISSIONS.includes(permission)
  )
    throw new AuthError();
  // The caller supplies a freshly loaded authenticated user; bind that identity to
  // the actual transaction before checking even the owner's unrestricted role.
  const [scope] = await tx
    .select({
      labId: sql<
        string | null
      >`nullif(current_setting('app.lab_id', true), '')`,
    })
    .from(sql`(select 1) as authorization_scope`);
  if (scope?.labId !== user.labId) throw new AuthError();
  if (user.labRole === "owner") return;
  const [override] = await tx
    .select()
    .from(rolePermissions)
    .where(
      and(
        eq(rolePermissions.labId, user.labId),
        eq(rolePermissions.role, user.labRole),
        eq(rolePermissions.permission, permission),
      ),
    )
    .limit(1);
  if (
    !(
      override?.enabled ??
      DEFAULT_PERMISSIONS[user.labRole]?.includes(permission) ??
      false
    )
  )
    throw new AuthError();
}

/** Presentation permissions for an authenticated user inside their tenant transaction. */
export async function labGrants(tx: Tx, user: User): Promise<Permission[]> {
  if (!user.active || !user.labId || !user.labRole) return [];
  if (user.labRole === "owner") return [...ALL_PERMISSIONS];
  const rows = await tx
    .select()
    .from(rolePermissions)
    .where(
      and(
        eq(rolePermissions.labId, user.labId),
        eq(rolePermissions.role, user.labRole),
      ),
    );
  const overrides = new Map(rows.map((r) => [r.permission, r.enabled]));
  return ALL_PERMISSIONS.filter(
    (p) =>
      overrides.get(p) ??
      DEFAULT_PERMISSIONS[user.labRole!]?.includes(p) ??
      false,
  );
}
