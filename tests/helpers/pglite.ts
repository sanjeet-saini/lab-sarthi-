import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import * as schema from "../../src/server/db/schema";
import { setDatabaseForTests } from "../../src/server/db/client";

/** Apply the real migrations, then exercise requests as the restricted app role. */
export async function createTestDatabase(
  beforeMigration?: (file: string, pg: PGlite) => Promise<void>,
) {
  const pg = new PGlite();
  const migrations = resolve(process.cwd(), "src/server/db/migrations");
  const files = (await readdir(migrations))
    .filter((file) => /^\d.*\.sql$/.test(file))
    .sort();
  if (!files.length)
    throw new Error("No numbered database migrations were found");
  for (const file of files) {
    await beforeMigration?.(file, pg);
    await pg.exec(await readFile(resolve(migrations, file), "utf8"));
  }
  await pg.exec("SET ROLE app_user");
  const db = drizzle(pg, { schema });
  setDatabaseForTests(db);
  return {
    pg,
    db,
    async close() {
      setDatabaseForTests(null);
      await pg.close();
    },
  };
}

export type TestDatabase = Awaited<ReturnType<typeof createTestDatabase>>;
