import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import { drizzle as pgliteDrizzle } from "drizzle-orm/pglite";
import { PGlite } from "@electric-sql/pglite";
import * as schema from "./schema";
export type Database = PgliteDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
type Runtime = {
  database?: Database;
  ready?: Promise<void>;
  verifiedRole?: Promise<void>;
};
const shared = globalThis as typeof globalThis & {
  __labSarthiDatabase?: Runtime;
};
const runtime = (shared.__labSarthiDatabase ??= {});
let injected: Database | null = null;
export function setDatabaseForTests(value: Database | null) {
  if (process.env.NODE_ENV === "production")
    throw new Error("Test database injection disabled");
  injected = value;
}
export function getDatabase(): Database {
  if (injected) return injected;
  if (!runtime.database) {
    if (!process.env.DATABASE_URL)
      throw new Error("Database is not configured");
    if (process.env.DATABASE_URL.startsWith("pglite://")) {
      if (
        process.env.NODE_ENV === "production" ||
        process.env.LAB_SARTHI_E2E !== "1"
      )
        throw new Error(
          "Embedded database is restricted to local end-to-end tests",
        );
      const pg = new PGlite(process.env.DATABASE_URL.slice("pglite://".length));
      runtime.database = pgliteDrizzle(pg, { schema });
      runtime.ready = prepareLocalTestDatabase(pg);
    } else
      runtime.database = drizzle(
        postgres(process.env.DATABASE_URL, { max: 8, idle_timeout: 20 }),
        { schema },
      ) as unknown as Database;
  }
  return runtime.database;
}
async function prepareLocalTestDatabase(pg: PGlite) {
  const { readdir, readFile } = await import("node:fs/promises");
  const { resolve } = await import("node:path");
  const { createHash } = await import("node:crypto");
  await pg.exec(
    "CREATE TABLE IF NOT EXISTS local_test_migrations(name text primary key, digest text not null)",
  );
  const directory = resolve(process.cwd(), "src/server/db/migrations");
  for (const name of (await readdir(directory))
    .filter((f) => /^\d.*\.sql$/.test(f))
    .sort()) {
    const source = await readFile(resolve(directory, name), "utf8");
    const digest = createHash("sha256").update(source).digest("hex");
    const existing = await pg.query<{ digest: string }>(
      "select digest from local_test_migrations where name=$1",
      [name],
    );
    if (existing.rows[0]) {
      if (existing.rows[0].digest !== digest)
        throw new Error("An applied migration changed");
      continue;
    }
    await pg.transaction(async (tx) => {
      await tx.exec(source);
      await tx.query(
        "insert into local_test_migrations(name,digest)values($1,$2)",
        [name, digest],
      );
    });
  }
  const { hash } = await import("@node-rs/argon2");
  const email = process.env.E2E_ADMIN_EMAIL;
  const password = process.env.E2E_ADMIN_PASSWORD;
  if (!email || !password)
    throw new Error("End-to-end test account is not configured");
  const passwordHash = await hash(password, { algorithm: 2 });
  await pg.query(
    "insert into users(email,name,platform_role,password_hash)values($1,'Test administrator','super_admin',$2) on conflict(email)do nothing",
    [email, passwordHash],
  );
  await pg.exec(
    "REVOKE ALL ON local_test_migrations FROM app_user; SET ROLE app_user",
  );
}
export async function verifyDatabaseRole(): Promise<void> {
  if (injected) return;
  getDatabase();
  await runtime.ready;
  runtime.verifiedRole ??= (async () => {
    const { sql } = await import("drizzle-orm");
    const rows = await getDatabase()
      .select({
        rolsuper: sql<boolean>`rolsuper`,
        rolbypassrls: sql<boolean>`rolbypassrls`,
      })
      .from(sql`pg_roles`)
      .where(sql`rolname=current_user`);
    if (!rows[0] || rows[0].rolsuper || rows[0].rolbypassrls)
      throw new Error(
        "Application database role must enforce row-level security",
      );
  })();
  await runtime.verifiedRole;
}
