import { createHash } from "node:crypto";
import { and, eq, gt, inArray, sql } from "drizzle-orm";
import { rateLimits } from "../db/schema";
import { withPlatform } from "../db/tenant";

const WINDOW_MS = 15 * 60_000;
function loginBuckets(ip: string, identifier: string) {
  return [
    {
      name: `login:pair:${JSON.stringify([identifier, ip])}`,
      limit: 10,
      pair: true,
    },
    { name: `login:ip:${ip}`, limit: 100, pair: false },
    { name: `login:identifier:${identifier}`, limit: 20, pair: false },
  ]
    .map(({ name, ...bucket }) => ({
      ...bucket,
      key: createHash("sha256").update(name).digest("hex"),
    }))
    .sort((a, b) => a.key.localeCompare(b.key));
}

export async function isLoginAllowed(ip: string, identifier: string) {
  const buckets = loginBuckets(ip, identifier);
  return withPlatform(async (tx) => {
    const rows = await tx
      .select()
      .from(rateLimits)
      .where(
        and(
          inArray(
            rateLimits.key,
            buckets.map((bucket) => bucket.key),
          ),
          gt(rateLimits.expiresAt, new Date()),
        ),
      );
    return buckets.every(
      (bucket) =>
        (rows.find((row) => row.key === bucket.key)?.count ?? 0) < bucket.limit,
    );
  });
}

/** Recheck atomically after credential verification so concurrent failures share the same budgets. */
export async function finishLoginAttempt(
  ip: string,
  identifier: string,
  success: boolean,
) {
  const buckets = loginBuckets(ip, identifier);
  return withPlatform(async (tx) => {
    for (const bucket of buckets)
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext(${bucket.key}))`,
      );
    const rows = await tx
      .select()
      .from(rateLimits)
      .where(
        and(
          inArray(
            rateLimits.key,
            buckets.map((bucket) => bucket.key),
          ),
          gt(rateLimits.expiresAt, new Date()),
        ),
      );
    if (
      buckets.some(
        (bucket) =>
          (rows.find((row) => row.key === bucket.key)?.count ?? 0) >=
          bucket.limit,
      )
    )
      return false;
    if (success) {
      await tx
        .delete(rateLimits)
        .where(eq(rateLimits.key, buckets.find((bucket) => bucket.pair)!.key));
      return true;
    }
    for (const bucket of buckets) {
      const current = rows.find((row) => row.key === bucket.key);
      await tx
        .insert(rateLimits)
        .values({
          key: bucket.key,
          count: (current?.count ?? 0) + 1,
          expiresAt: current?.expiresAt ?? new Date(Date.now() + WINDOW_MS),
        })
        .onConflictDoUpdate({
          target: rateLimits.key,
          set: {
            count: (current?.count ?? 0) + 1,
            expiresAt: current?.expiresAt ?? new Date(Date.now() + WINDOW_MS),
          },
        });
    }
    return false;
  });
}

/** Atomic database counters are shared by every app process. Store hashes, not identifiers. */
export async function consumeRateLimit(
  scope: string,
  ip: string,
  identifier: string,
  limit = 10,
): Promise<boolean> {
  return countUse(
    [`${scope}:ip:${ip}`, `${scope}:identifier:${identifier}`],
    limit,
    15,
  );
}

/** Up to 30 wrong emails or numbers a day per address get a clear answer. */
export async function mayRevealUnknown(ip: string): Promise<boolean> {
  return countUse([`code-unknown:ip:${ip}`], 30, 24 * 60);
}

async function countUse(
  names: string[],
  limit: number,
  minutes: number,
): Promise<boolean> {
  const keys = names
    .map((key) => createHash("sha256").update(key).digest("hex"))
    .sort();
  return withPlatform(async (tx) => {
    let allowed = true;
    for (const key of keys) {
      const [row] = await tx
        .insert(rateLimits)
        .values({
          key,
          count: 1,
          expiresAt: new Date(Date.now() + minutes * 60_000),
        })
        .onConflictDoUpdate({
          target: rateLimits.key,
          set: {
            count: sql`case when ${rateLimits.expiresAt} <= now() then 1 else ${rateLimits.count} + 1 end`,
            expiresAt: sql`case when ${rateLimits.expiresAt} <= now() then now() + ${minutes} * interval '1 minute' else ${rateLimits.expiresAt} end`,
          },
        })
        .returning();
      if (row.count > limit) allowed = false;
    }
    return allowed;
  });
}
