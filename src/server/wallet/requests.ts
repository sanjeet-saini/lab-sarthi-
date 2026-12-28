import { requiresPasswordChange } from "@/server/auth/session";
import { eq } from "drizzle-orm";
import { formatINR } from "../../lib/money";
import { auditLog, labs, notifications, users } from "../db/schema";
import { withLab, withPlatform } from "../db/tenant";
import { AuthError, requirePermissionForUser } from "../auth/permissions";
import { PublicError } from "../http-error";

export async function requestWalletTopUp(
  labId: string,
  input: { amountPaise: bigint; reason: string },
  userId: string,
) {
  if (
    typeof input.amountPaise !== "bigint" ||
    input.amountPaise <= 0n ||
    input.amountPaise > 9_223_372_036_854_775_807n
  ) {
    throw new PublicError("Enter a positive wallet amount");
  }
  const reason = input.reason.trim();
  if (!reason || reason.length > 1000)
    throw new PublicError("Give a reason of up to 1000 characters");
  const actor = await withPlatform(async (tx) => {
    const [record] = await tx
      .select({ user: users, lab: labs })
      .from(users)
      .innerJoin(labs, eq(labs.id, users.labId))
      .where(eq(users.id, userId))
      .limit(1);
    if (
      !record?.user.active ||
      (await requiresPasswordChange(tx, record.user)) ||
      record.lab.id !== labId ||
      !["active", "trial", "trial_expired"].includes(record.lab.status)
    )
      throw new AuthError();
    return record.user;
  });
  return withLab(labId, async (tx) => {
    await requirePermissionForUser(tx, actor, "wallet.view");
    const [request] = await tx
      .insert(notifications)
      .values({
        labId,
        type: "wallet_topup",
        message: `Wallet top-up requested: ${formatINR(input.amountPaise)}. ${reason}`,
      })
      .returning();
    await tx.insert(auditLog).values({
      labId,
      userId: actor.id,
      action: "wallet.topup_requested",
      entityId: request.id,
      details: { amountPaise: input.amountPaise.toString(), reason },
    });
    return request;
  });
}
