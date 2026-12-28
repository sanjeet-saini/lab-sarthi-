import { and, eq, lte } from "drizzle-orm";
import { normalizeIndianMobile } from "../../lib/phone";
import { auditLog, labs, users } from "../db/schema";
import type { Tx } from "../db/client";

export function normalizeIdentifier(input: string): string | null {
  const value = input.trim().toLowerCase();
  if (value.length > 254) return null;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return value;
  return normalizeIndianMobile(value);
}

export async function findActiveUser(tx: Tx, identifier: string) {
  const normalized = normalizeIdentifier(identifier);
  if (!normalized) return null;
  const identifierFilter = normalized.includes("@")
    ? eq(users.email, normalized)
    : eq(users.phone, normalized);
  const resumed = await tx
    .update(users)
    .set({ active: true, platformStatus: "active", suspensionUntil: null })
    .where(
      and(
        identifierFilter,
        eq(users.platformStatus, "suspended"),
        lte(users.suspensionUntil, new Date()),
      ),
    )
    .returning({ id: users.id });
  for (const u of resumed)
    await tx
      .insert(auditLog)
      .values({
        userId: u.id,
        action: "platform-user.suspension-expired",
        entityId: u.id,
        details: { before: "suspended", after: "active", automatic: true },
      });
  const matches = await tx
    .select()
    .from(users)
    .where(
      and(
        normalized.includes("@")
          ? eq(users.email, normalized)
          : eq(users.phone, normalized),
        eq(users.active, true),
      ),
    )
    .limit(2);
  if (matches.length !== 1) return null;
  const [user] = matches;
  if (!user) return null;
  if (user.labId) {
    const [lab] = await tx
      .select()
      .from(labs)
      .where(eq(labs.id, user.labId))
      .limit(1);
    if (!lab || !["active", "trial", "trial_expired"].includes(lab.status))
      return null;
  }
  return user;
}
