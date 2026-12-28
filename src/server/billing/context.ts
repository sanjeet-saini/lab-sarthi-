import { requiresPasswordChange } from "@/server/auth/session";
import { assertCanCreate } from "../trials";
import { and, eq } from "drizzle-orm";
import { labs, users } from "../db/schema";
import type { Tx } from "../db/client";
import {
  AuthError,
  requirePermissionForUser,
  type Permission,
} from "../auth/permissions";

/** Fresh identity and tenant checks belong to the same transaction as the write. */
export async function authorizeLab(
  tx: Tx,
  labId: string,
  userId: string,
  permission: Permission,
) {
  const [user] = await tx
    .select()
    .from(users)
    .where(and(eq(users.id, userId), eq(users.labId, labId)))
    .limit(1);
  const [lab] = await tx.select().from(labs).where(eq(labs.id, labId)).limit(1);
  if (
    !user?.active ||
    (await requiresPasswordChange(tx, user)) ||
    !lab ||
    !["active", "trial", "trial_expired"].includes(lab.status)
  )
    throw new AuthError();
  if (permission === "patients.register") assertCanCreate(lab);
  await requirePermissionForUser(tx, user, permission);
  return { user, lab };
}
