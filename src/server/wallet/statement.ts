import { requiresPasswordChange } from "../auth/session";
import { and, eq, desc, getTableColumns, sql } from "drizzle-orm";
import {
  labs,
  resellers,
  users,
  walletLedger,
  wallets,
  platformSettings,
} from "../db/schema";
import { withPlatform } from "../db/tenant";
import { requirePermissionForUser, AuthError } from "../auth/permissions";
import { platformActor } from "../platform/labs";
import { PublicError } from "../http-error";

export async function statement(
  userId: string,
  walletId: string,
  entry?: string | null,
) {
  return withPlatform(async (tx) => {
    const [viewer] = await tx.select().from(users).where(eq(users.id, userId));
    if (!viewer?.active || (await requiresPasswordChange(tx, viewer)))
      throw new AuthError();
    const [wallet] = await tx
      .select()
      .from(wallets)
      .where(eq(wallets.id, walletId));
    if (!wallet) throw new PublicError("Wallet unavailable", 404);
    const [lab] =
      wallet.ownerType === "lab"
        ? await tx
            .select()
            .from(labs)
            .where(eq(labs.id, wallet.ownerId))
            .for("share")
        : [];
    const [seller] =
      wallet.ownerType === "reseller"
        ? await tx
            .select()
            .from(resellers)
            .where(eq(resellers.id, wallet.ownerId))
        : [];
    if (viewer.labId) {
      if (viewer.labId !== lab?.id) throw new AuthError();
      await tx.execute(
        sql`select set_config('app.lab_id',${viewer.labId},true)`,
      );
      await requirePermissionForUser(tx, viewer, "wallet.view");
    } else {
      const actor = await platformActor(tx, viewer.id,undefined,"wallets.view");
      if (
        actor.platformRole === "reseller" &&
        actor.resellerId !== (lab?.resellerId ?? seller?.id)
      )
        throw new AuthError();
    }
    const rows = await tx
      .select({
        ...getTableColumns(walletLedger),
        actorName: sql<string>`coalesce(nullif(${users.name},''),${users.email},'System')`,
      })
      .from(walletLedger)
      .leftJoin(users, eq(users.id, walletLedger.userId))
      .where(
        and(
          eq(walletLedger.walletId, wallet.id),
          entry ? eq(walletLedger.id, entry) : undefined,
        ),
      )
      .orderBy(desc(walletLedger.createdAt), desc(walletLedger.id));
    const [config] = await tx
      .select({ gst: platformSettings.gstDetails })
      .from(platformSettings)
      .where(eq(platformSettings.id, 1));
    return {
      rows,
      code: lab?.customerCode ?? seller?.resellerCode ?? "",
      name: lab?.name ?? seller?.name ?? "",
      gst: config?.gst ?? {},
    };
  });
}
export function csvCell(v: unknown) {
  const s = String(v ?? "");
  return (
    '"' +
    (/^[\s]*[=+@-]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? "'" : "") +
    s.replaceAll('"', '""') +
    '"'
  );
}
