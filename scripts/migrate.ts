import postgres from "postgres";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export type MigrationExecutor = {
  query(
    statement: string,
    parameters?: readonly string[],
  ): Promise<Record<string, unknown>[]>;
  execute(statement: string): Promise<void>;
  transaction<T>(
    callback: (transaction: MigrationExecutor) => Promise<T>,
  ): Promise<T>;
};

export function createPostgresExecutor(
  client: postgres.Sql | postgres.TransactionSql,
): MigrationExecutor {
  return {
    async query(statement, parameters = []) {
      return Array.from(
        await client.unsafe(statement, [...parameters]),
      ) as Record<string, unknown>[];
    },
    async execute(statement) {
      await client.unsafe(statement).simple();
    },
    async transaction<T>(
      callback: (transaction: MigrationExecutor) => Promise<T>,
    ): Promise<T> {
      if (!("begin" in client))
        throw new Error("Nested migration transactions are not supported");
      return (await client.begin((transaction) =>
        callback(createPostgresExecutor(transaction)),
      )) as T;
    },
  };
}

export async function runMigrations(
  database: MigrationExecutor,
  options: { directory?: string; appPassword?: string } = {},
) {
  const directory = options.directory ?? resolve("src/server/db/migrations");
  const files = (await readdir(directory))
    .filter((file) => file.endsWith(".sql"))
    .sort();
  if (
    !files.length ||
    files.some((file) => !/^\d{4,}_[a-z0-9_]+\.sql$/.test(file))
  )
    throw new Error("Expected numbered SQL migration files");
  const versions = files.map((file) => file.split("_")[0]);
  if (new Set(versions).size !== versions.length)
    throw new Error("Duplicate migration version");
  if (
    options.appPassword !== undefined &&
    (options.appPassword.length < 24 || options.appPassword.includes("\0"))
  )
    throw new Error(
      "The application database password must contain at least 24 characters",
    );
  const applied: string[] = [];
  // The production adapter uses one PostgreSQL connection for the complete run.
  await database.query("SELECT pg_advisory_lock(731904, 1)");
  try {
    await database.execute(
      "CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())",
    );
    const previous = await database.query(
      "SELECT version, checksum FROM schema_migrations ORDER BY version",
    );
    const recorded = new Map(
      previous.map((row) => [String(row.version), String(row.checksum)]),
    );
    for (const version of recorded.keys())
      if (!files.includes(version))
        throw new Error(`An applied migration is missing: ${version}`);
    const pending: { file: string; source: string; checksum: string }[] = [];
    // Validate all existing checksums before applying any new file.
    for (const file of files) {
      const source = await readFile(resolve(directory, file), "utf8");
      const checksum = createHash("sha256").update(source).digest("hex");
      if (recorded.has(file)) {
        if (recorded.get(file) !== checksum)
          throw new Error(`An applied migration has changed: ${file}`);
      } else pending.push({ file, source, checksum });
    }
    for (const migration of pending) {
      await database.transaction(async (transaction) => {
        await transaction.execute(migration.source);
        await transaction.query(
          "INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2)",
          [migration.file, migration.checksum],
        );
      });
      applied.push(migration.file);
    }
    // A migration grants ordinary table access to app_user; explicitly protect
    // the deploy journal, including after any future migration that grants tables.
    await database.execute(
      "REVOKE ALL ON TABLE schema_migrations FROM app_user",
    );
    const [role] = await database.query(
      "SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname='app_user'",
    );
    if (!role || role.rolsuper || role.rolbypassrls)
      throw new Error(
        "The application database role must enforce row-level security",
      );
    if (options.appPassword !== undefined) {
      const [formatted] = await database.query(
        "SELECT format('ALTER ROLE app_user PASSWORD %L', $1::text) AS statement",
        [options.appPassword],
      );
      if (typeof formatted?.statement !== "string")
        throw new Error("Could not configure the application database role");
      // The password is safely quoted by PostgreSQL and is never logged or saved.
      await database.execute(formatted.statement);
    }
    return { applied };
  } finally {
    try {
      const [state] = await database.query(
        "SELECT to_regclass('schema_migrations') IS NOT NULL AS journal_exists, EXISTS (SELECT 1 FROM pg_roles WHERE rolname='app_user') AS role_exists",
      );
      if (state?.journal_exists && state.role_exists)
        await database.execute(
          "REVOKE ALL ON TABLE schema_migrations FROM app_user",
        );
    } finally {
      await database.query("SELECT pg_advisory_unlock(731904, 1)");
    }
  }
}

async function main() {
  const url = process.env.MIGRATION_DATABASE_URL;
  const password = process.env.APP_DATABASE_PASSWORD;
  if (!url || !password || password.length < 24)
    throw new Error(
      "Configure migration credentials before running migrations",
    );
  const client = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
  try {
    const result = await runMigrations(createPostgresExecutor(client), {
      appPassword: password,
    });
    console.log(
      `Applied ${result.applied.length} migration(s). Database is ready.`,
    );
  } finally {
    await client.end({ timeout: 5 });
  }
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main().catch(() => {
    console.error(
      "Migration failed. Check configuration and the migration journal; database details are not printed.",
    );
    process.exitCode = 1;
  });
}
