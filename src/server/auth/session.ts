import { hasPlatformPermission } from "@/lib/platform-permissions";
import { expireTrial } from "../trials";
import { randomBytes } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import {
  auditLog,
  labs,
  platformSettings,
  resellers,
  sessions,
  users,
  type Lab,
  type User,
} from "../db/schema";
import { withLab, withPlatform } from "../db/tenant";
import { tokenDigest } from "./crypto";
import {
  AuthError,
  requirePermissionForUser,
  type Permission,
  type PlatformRole,
} from "./permissions";
export { requirePermissionForUser, AuthError } from "./permissions";
export type { Permission, PlatformRole } from "./permissions";

export type Ctx = {
  user: User;
  lab?: Lab;
  impersonatedBy?: string;
  accountCode?: string;
  workspaceName?: string;
};
export const SESSION_COOKIE = "lab_sarthi_session";
const SESSION_MS = 30 * 86_400_000;
type CookieOptions = {
  httpOnly: boolean;
  secure: boolean;
  sameSite: "lax";
  path: string;
  maxAge: number;
};
type TestCookieStore = {
  get(name: string): string | undefined;
  set(name: string, value: string, options: CookieOptions): void;
  delete(name: string): void;
};
let testCookieStore: TestCookieStore | null = null;
export function setSessionCookieStoreForTests(store: TestCookieStore | null) {
  if (process.env.NODE_ENV === "production")
    throw new Error("Test cookie injection disabled");
  testCookieStore = store;
}
async function readCookie(name = SESSION_COOKIE) {
  return testCookieStore
    ? testCookieStore.get(name)
    : (await cookies()).get(name)?.value;
}
async function writeCookie(token: string, name = SESSION_COOKIE) {
  const options: CookieOptions = {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MS / 1000,
  };
  if (testCookieStore) testCookieStore.set(name, token, options);
  else (await cookies()).set(name, token, options);
}
const RETURN_COOKIE = "lab_sarthi_admin_return";
async function mayActAs(
  tx: import("../db/client").Tx,
  actor: User,
  target: User,
) {
  if (
    !actor.active ||
    actor.mustChangePassword ||
    !target.active ||
    actor.id === target.id
  )
    return false;
  if (
    !target.labId &&
    target.platformRole &&
    target.platformRole !== "reseller"
  ) {
    // Platform workspaces can expose all of the target's privileges.
    if (actor.platformRole === "super_admin") return true;
    if (!hasPlatformPermission(actor, "platform-users.manage")) return false;
    const { mayManage } = await import("../platform/people");
    return mayManage(actor, target);
  }
  if (
    !hasPlatformPermission(
      actor,
      target.labId ? "labs.login-as" : "resellers.login-as",
    )
  )
    return false;
  if (
    !(target.labId && target.labRole && !target.platformRole) &&
    !(!target.labId && target.platformRole === "reseller" && target.resellerId)
  )
    return false;
  if (actor.platformRole === "admin") {
    const [settings] = await tx
      .select()
      .from(platformSettings)
      .where(eq(platformSettings.id, 1));
    return !!settings?.adminImpersonate;
  }
  if (actor.platformRole === "super_admin" || actor.platformRole === "custom")
    return true;
  if (actor.platformRole !== "reseller" || !actor.resellerId || !target.labId)
    return false;
  const [reseller] = await tx
    .select()
    .from(resellers)
    .where(eq(resellers.id, actor.resellerId));
  const [lab] = await tx.select().from(labs).where(eq(labs.id, target.labId));
  return reseller?.status === "active" && lab?.resellerId === actor.resellerId;
}
/** Check the actual child/parent session under the caller's transaction before bypassing onboarding. */
export async function requiresPasswordChange(
  tx: import("../db/client").Tx,
  user: User,
) {
  if (!user.mustChangePassword) return false;
  let child, original;
  try {
    child = await readCookie();
    original = await readCookie(RETURN_COOKIE);
  } catch {
    return true;
  }
  if (!child || !original) return true;
  const [previous] = await tx
    .select({ scope: sql<string>`current_setting('app.platform',true)` })
    .from(sql`(select 1) as current_scope`);
  await tx.execute(sql`select set_config('app.platform','on',true)`);
  try {
    const [session] = await tx
      .select()
      .from(sessions)
      .where(eq(sessions.id, tokenDigest(child)));
    if (
      !session ||
      session.userId !== user.id ||
      session.parentId !== tokenDigest(original) ||
      session.expiresAt <= new Date()
    )
      return true;
    const [parent] = await tx
      .select()
      .from(sessions)
      .where(eq(sessions.id, session.parentId));
    if (!parent || parent.parentId || parent.expiresAt <= new Date())
      return true;
    const [actor] = await tx
      .select()
      .from(users)
      .where(eq(users.id, parent.userId));
    return !actor || !(await mayActAs(tx, actor, user));
  } finally {
    await tx.execute(
      sql`select set_config('app.platform',${previous.scope || "off"},true)`,
    );
  }
}
export async function startImpersonation(targetId: string) {
  const original = await readCookie();
  if (!original || (await readCookie(RETURN_COOKIE))) throw new AuthError();
  const child = randomBytes(32).toString("base64url");
  const path = await withPlatform(async (tx) => {
    const [parent] = await tx
      .select()
      .from(sessions)
      .where(eq(sessions.id, tokenDigest(original)))
      .for("update");
    if (!parent || parent.parentId || parent.expiresAt <= new Date())
      throw new AuthError();
    const [actor] = await tx
      .select()
      .from(users)
      .where(eq(users.id, parent.userId));
    const [target] = await tx
      .select()
      .from(users)
      .where(eq(users.id, targetId));
    if (!actor || !target || !(await mayActAs(tx, actor, target)))
      throw new AuthError();
    if (target.labId) {
      const [lab] = await tx
        .select()
        .from(labs)
        .where(eq(labs.id, target.labId));
      if (!lab || !["active", "trial", "trial_expired"].includes(lab.status))
        throw new AuthError();
    } else if (target.platformRole === "reseller") {
      const [reseller] = await tx
        .select()
        .from(resellers)
        .where(eq(resellers.id, target.resellerId!));
      if (reseller?.status !== "active") throw new AuthError();
    }
    await tx.insert(sessions).values({
      id: tokenDigest(child),
      parentId: parent.id,
      impersonatorId: actor.id,
      userId: target.id,
      expiresAt: new Date(Date.now() + 3600000),
    });
    await tx.insert(auditLog).values({
      labId: target.labId,
      userId: actor.id,
      action: "impersonation.start",
      entityId: target.id,
      details: { expiresInMinutes: 60 },
    });
    return target.labId ? "/" : "/admin";
  });
  await writeCookie(original, RETURN_COOKIE);
  await writeCookie(child);
  return { redirect: path };
}
export async function returnToAdmin() {
  const parent = await readCookie(RETURN_COOKIE),
    child = await readCookie();
  if (!parent || !child) throw new AuthError();
  await withPlatform(async (tx) => {
    const [original] = await tx
      .select()
      .from(sessions)
      .where(eq(sessions.id, tokenDigest(parent)));
    if (!original || original.parentId || original.expiresAt <= new Date())
      throw new AuthError();
    const [session] = await tx
      .select()
      .from(sessions)
      .where(eq(sessions.id, tokenDigest(child)))
      .for("update");
    if (session && session.parentId !== original.id) throw new AuthError();
    if (session) {
      await tx.execute(
        sql`select set_config('app.impersonation_end','returned',true)`,
      );
      await tx.delete(sessions).where(eq(sessions.id, session.id));
    }
  });
  if (testCookieStore) testCookieStore.delete(RETURN_COOKIE);
  else (await cookies()).delete(RETURN_COOKIE);
  await writeCookie(parent);
  return { redirect: "/admin" };
}
export async function createSession(userId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await withPlatform(async (tx) => {
    const [user] = await tx
      .select()
      .from(users)
      .where(and(eq(users.id, userId), eq(users.active, true)))
      .limit(1);
    if (!user) throw new AuthError("Sign in to continue", 401);
    if (user.labId) {
      const [lab] = await tx
        .select()
        .from(labs)
        .where(eq(labs.id, user.labId))
        .limit(1);
      if (!lab || !["active", "trial", "trial_expired"].includes(lab.status))
        throw new AuthError("This account is unavailable", 401);
    }
    await tx.insert(sessions).values({
      id: tokenDigest(token),
      userId,
      expiresAt: new Date(Date.now() + SESSION_MS),
    });
  });
  return token;
}
export async function resolveSession(token: string): Promise<Ctx | null> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  return withPlatform(async (tx) => {
    const [session] = await tx
      .select()
      .from(sessions)
      .where(eq(sessions.id, tokenDigest(token)))
      .limit(1);
    if (!session) return null;
    if (session.expiresAt <= new Date()) {
      if (session.parentId)
        await tx.delete(sessions).where(eq(sessions.id, session.id));
      return null;
    }
    const [user] = await tx
      .select()
      .from(users)
      .where(and(eq(users.id, session.userId), eq(users.active, true)))
      .limit(1);
    if (!user) return null;
    let impersonatedBy: string | undefined;
    if (session.parentId) {
      const [parent] = await tx
        .select()
        .from(sessions)
        .where(eq(sessions.id, session.parentId));
      if (!parent || parent.parentId || parent.expiresAt <= new Date())
        return null;
      const [actor] = await tx
        .select()
        .from(users)
        .where(eq(users.id, parent.userId));
      if (!actor || !(await mayActAs(tx, actor, user))) return null;
      impersonatedBy = actor.id;
    }
    if (user.labId) await expireTrial(tx, user.labId);
    const [lab] = user.labId
      ? await tx.select().from(labs).where(eq(labs.id, user.labId)).limit(1)
      : [];
    if (
      user.labId &&
      (!lab || !["active", "trial", "trial_expired"].includes(lab.status))
    )
      return null;
    if (!session.parentId)
      await tx
        .update(sessions)
        .set({ expiresAt: new Date(Date.now() + SESSION_MS) })
        .where(eq(sessions.id, session.id));
    const [reseller] =
      user.platformRole === "reseller" && user.resellerId
        ? await tx
            .select()
            .from(resellers)
            .where(eq(resellers.id, user.resellerId))
        : [];
    if (user.platformRole === "reseller" && reseller?.status !== "active")
      return null;
    return {
      user: impersonatedBy ? { ...user, mustChangePassword: false } : user,
      ...(lab ? { lab } : {}),
      impersonatedBy,
      accountCode: lab?.customerCode ?? reseller?.resellerCode,
      workspaceName: lab?.name ?? reseller?.name ?? "Platform",
    };
  });
}
export async function getSession(): Promise<Ctx | null> {
  const token = await readCookie();
  if (!token) return null;
  const context = await resolveSession(token);
  if (context) {
    // Server components cannot write cookies; route handlers refresh the browser expiry.
    try {
      await writeCookie(token);
    } catch {
      /* Read-only render context. */
    }
  }
  return context;
}
export async function signInUser(userId: string): Promise<Ctx> {
  if (await readCookie(RETURN_COOKIE)) {
    if ((await getSession())?.impersonatedBy)
      throw new AuthError("Return to admin before signing in again");
    await clearCookie(RETURN_COOKIE);
  }
  const token = await createSession(userId);
  await writeCookie(token);
  const context = await resolveSession(token);
  if (!context) throw new AuthError("Sign in to continue", 401);
  return context;
}
async function clearCookie(name: string) {
  if (testCookieStore) testCookieStore.delete(name);
  else (await cookies()).delete(name);
}
export async function signOut(): Promise<void> {
  if (await readCookie(RETURN_COOKIE)) {
    try {
      await returnToAdmin();
    } catch (error) {
      if (!(error instanceof AuthError)) throw error;
      await clearCookie(RETURN_COOKIE);
    }
  }
  const token = await readCookie();
  if (token)
    await withPlatform((tx) =>
      tx.delete(sessions).where(eq(sessions.id, tokenDigest(token))),
    );
  if (testCookieStore) testCookieStore.delete(SESSION_COOKIE);
  else (await cookies()).delete(SESSION_COOKIE);
}
export async function requireLabPermission(
  permission: Permission,
): Promise<Ctx & { lab: Lab }> {
  const context = await getSession();
  if (!context) throw new AuthError("Sign in to continue", 401);
  if (!context.lab) throw new AuthError();
  if (context.user.mustChangePassword)
    throw new AuthError("Update your profile and password first");
  await withLab(context.lab.id, (tx) =>
    requirePermissionForUser(tx, context.user, permission),
  );
  return context as Ctx & { lab: Lab };
}
export async function requirePlatform(
  roles: PlatformRole[] = ["super_admin", "admin", "reseller", "custom"],
): Promise<Ctx> {
  const context = await getSession();
  if (!context) throw new AuthError("Sign in to continue", 401);
  if (
    context.user.mustChangePassword ||
    !roles.includes(context.user.platformRole as PlatformRole)
  )
    throw new AuthError();
  return context;
}
