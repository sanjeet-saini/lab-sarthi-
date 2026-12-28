import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { mkdir, readdir, readFile, writeFile, rm } from "node:fs/promises";
import { resolve, join, relative } from "node:path";
import { randomUUID } from "node:crypto";
import { runMigrations, type MigrationExecutor } from "../../scripts/migrate";

describe("deployment migration runner", () => {
  const directory = resolve(".cache/test-migrations", randomUUID());
  let pg: PGlite;
  let executor: MigrationExecutor;
  function adapter(
    client: Pick<PGlite, "query" | "exec" | "transaction">,
  ): MigrationExecutor {
    return {
      async query(query, parameters = []) {
        return (
          await client.query<Record<string, unknown>>(query, [...parameters])
        ).rows;
      },
      async execute(query) {
        await client.exec(query);
      },
      async transaction(callback) {
        return client.transaction((tx) =>
          callback(
            adapter(
              tx as unknown as Pick<PGlite, "query" | "exec" | "transaction">,
            ),
          ),
        );
      },
    };
  }
  beforeAll(async () => {
    await mkdir(directory, { recursive: true });
    const source = resolve("src/server/db/migrations");
    for (const file of await readdir(source))
      if (/^\d.*\.sql$/.test(file))
        await writeFile(
          join(directory, file),
          await readFile(join(source, file)),
        );
    pg = new PGlite();
    executor = adapter(pg);
  });
  afterAll(async () => {
    await pg?.close();
    const root = resolve(".cache/test-migrations");
    const target = resolve(directory);
    if (!relative(root, target).startsWith("..") && target !== root)
      await rm(target, { recursive: true, force: true });
  });
  it("applies every real numbered migration atomically and a second run is a no-op", async () => {
    const first = await runMigrations(executor, { directory });
    expect(first.applied.length).toBeGreaterThanOrEqual(6);
    expect((await runMigrations(executor, { directory })).applied).toEqual([]);
    // The review migration also remains safe if an operator explicitly reruns its SQL.
    await executor.execute(
      await readFile(join(directory, "0008_review_fixes.sql"), "utf8"),
    );
    const count = await pg.query<{ count: number }>(
      "select count(*)::int as count from schema_migrations",
    );
    expect(count.rows[0].count).toBe(first.applied.length);
    await pg.exec("SET ROLE app_user");
    await expect(pg.query("select * from schema_migrations")).rejects.toThrow();
    await pg.exec("RESET ROLE");
  });
  it("switches a configured lab to Classic once and preserves its other print options", async () => {
    const old = new PGlite();
    try {
      const file = "0021_classic_reports.sql";
      for (const name of (await readdir(directory)).filter(name => /^\d.*\.sql$/.test(name) && name < file).sort())
        await old.exec(await readFile(join(directory,name),"utf8"));
      const lab = randomUUID();
      await old.query("INSERT INTO labs(id,name) VALUES ($1,'Example lab')",[lab]);
      await old.query("INSERT INTO lab_settings(lab_id,print) VALUES ($1,$2::jsonb)",[lab,JSON.stringify({template:"classic",qr:false})]);
      const sql = await readFile(join(directory,file),"utf8");
      await old.exec(sql);
      const settings = async () => (await old.query<{print: Record<string,unknown>}>("SELECT print FROM lab_settings WHERE lab_id=$1",[lab])).rows[0].print;
      expect(await settings()).toMatchObject({template:"classic",previousTemplate:"classic-legacy",qr:false});
      await old.query("UPDATE lab_settings SET print=jsonb_set(print,'{template}',to_jsonb('modern'::text)) WHERE lab_id=$1",[lab]);
      await old.exec(sql);
      expect(await settings()).toMatchObject({template:"modern",previousTemplate:"classic-legacy",qr:false});
    } finally {await old.close();}
  });
  it("rejects an edited applied migration before running further SQL", async () => {
    const file = join(
      directory,
      (await readdir(directory)).filter((file) =>
        /^0001.*\.sql$/.test(file),
      )[0],
    );
    const original = await readFile(file, "utf8");
    await writeFile(file, `${original}\n-- Changed after application\n`);
    try {
      await expect(runMigrations(executor, { directory })).rejects.toThrow(
        /changed/i,
      );
    } finally {
      await writeFile(file, original);
    }
  });
  it("rolls back a failed migration together with its journal entry", async () => {
    const file = join(directory, "9999_failure_probe.sql");
    await writeFile(
      file,
      "CREATE TABLE migration_failure_probe (id integer); SELECT missing_failure_column;",
    );
    await expect(runMigrations(executor, { directory })).rejects.toThrow();
    const relation = await pg.query<{ relation: string | null }>(
      "select to_regclass('migration_failure_probe')::text as relation",
    );
    expect(relation.rows[0].relation).toBeNull();
    const journal = await pg.query(
      "select * from schema_migrations where version='9999_failure_probe.sql'",
    );
    expect(journal.rows).toHaveLength(0);
  });

  it("keeps the journal private if a later migration fails after granting app access", async () => {
    const failingDirectory = join(directory, "fresh-failure");
    await mkdir(failingDirectory);
    await writeFile(
      join(failingDirectory, "0001_grant.sql"),
      "CREATE ROLE app_user NOSUPERUSER NOBYPASSRLS; GRANT SELECT ON schema_migrations TO app_user;",
    );
    await writeFile(
      join(failingDirectory, "0002_failure.sql"),
      "SELECT missing_failure_column;",
    );
    const fresh = new PGlite();
    try {
      await expect(
        runMigrations(adapter(fresh), { directory: failingDirectory }),
      ).rejects.toThrow();
      await fresh.exec("SET ROLE app_user");
      await expect(
        fresh.query("SELECT * FROM schema_migrations"),
      ).rejects.toThrow();
    } finally {
      await fresh.close();
    }
  });
});
