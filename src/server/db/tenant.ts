import { sql } from "drizzle-orm";
import { getDatabase, verifyDatabaseRole, type Tx } from "./client";
import { actingContext } from "../auth/acting-context";
import { auditLog } from "./schema";
async function runScoped<T>(
  tx: Tx,
  fn: (tx: Tx) => Promise<T>,
  labId?: string,
) {
  const acting = actingContext.getStore();
  if (!acting) return fn(tx);
  await tx.execute(
    sql`select set_config('app.impersonated_by', ${acting.actor}, true)`,
  );
  const result = await fn(tx);
  const [activity] = await tx
    .select({ modified: sql<boolean>`txid_current_if_assigned() is not null` })
    .from(sql`(select 1) as transaction_state`);
  if (activity.modified)
    await tx.insert(auditLog).values({
      labId: labId ?? acting.labId,
      userId: acting.target,
      action: "impersonation.write",
      entityId: acting.target,
      details: { operation: acting.action },
    });
  return result;
}
export type { Tx } from "./client";
export async function withLab<T>(
  labId: string,
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  if (!/^[0-9a-f-]{36}$/i.test(labId)) throw new Error("Invalid lab");
  await verifyDatabaseRole();
  return getDatabase().transaction(async (tx) => {
    await tx.execute(
      sql`select set_config('app.lab_id', ${labId}, true), set_config('app.platform', 'off', true)`,
    );
    return runScoped(tx, fn, labId);
  });
}
/** Trusted server-only boundary. Callers must authorize before entering. */
export async function withPlatform<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  await verifyDatabaseRole();
  return getDatabase().transaction(async (tx) => {
    await tx.execute(
      sql`select set_config('app.platform', 'on', true), set_config('app.lab_id', '', true)`,
    );
    return runScoped(tx, fn);
  });
}
