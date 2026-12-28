import postgres from "postgres";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createPostgresExecutor, type MigrationExecutor } from "./migrate.ts";

export async function createSuperAdminInvite(
  database: MigrationExecutor,
  input: { email: string; appUrl: string; sessionSecret: string },
): Promise<{ created: boolean; inviteUrl: string | null }> {
  const email = input.email.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new Error("Enter a valid administrator email");
  if (input.sessionSecret.length < 32)
    throw new Error("Configure session security first");
  const base = new URL(input.appUrl);
  if (
    base.username ||
    base.password ||
    (base.protocol !== "https:" &&
      !(
        base.protocol === "http:" &&
        ["localhost", "127.0.0.1"].includes(base.hostname)
      ))
  )
    throw new Error("Use the HTTPS application URL");
  return database.transaction(async (transaction) => {
    await transaction.query("SELECT pg_advisory_xact_lock(731904, 2)");
    await transaction.query("SELECT set_config('app.platform', 'on', true)");
    const [existing] = await transaction.query(
      "SELECT id, platform_role, active, must_change_password FROM users WHERE email=$1 FOR UPDATE",
      [email],
    );
    if (
      existing &&
      (existing.platform_role !== "super_admin" || !existing.active)
    )
      throw new Error("The existing account cannot be replaced or promoted");
    if (existing && !existing.must_change_password)
      return { created: false, inviteUrl: null };
    const userId = existing ? String(existing.id) : randomUUID();
    if (!existing)
      await transaction.query(
        "INSERT INTO users (id,name,email,platform_role,must_change_password,active) VALUES ($1,'Super administrator',$2,'super_admin',true,true)",
        [userId, email],
      );
    const token = randomBytes(32).toString("base64url");
    const digest = createHmac("sha256", input.sessionSecret)
      .update(token)
      .digest("hex");
    const expiresAt = new Date(Date.now() + 7 * 86_400_000).toISOString();
    await transaction.query(
      "UPDATE invitations SET consumed=true WHERE user_id=$1",
      [userId],
    );
    await transaction.query(
      "INSERT INTO invitations (id,digest,user_id,expires_at) VALUES ($1,$2,$3,$4)",
      [randomUUID(), digest, userId, expiresAt],
    );
    return {
      created: !existing,
      inviteUrl: new URL(`/invite/${token}`, base).toString(),
    };
  });
}

async function main() {
  const email = process.argv[2];
  const url = process.env.DATABASE_URL;
  const sessionSecret = process.env.SESSION_SECRET;
  const appUrl = process.env.APP_URL;
  if (!email || !url || !sessionSecret || !appUrl)
    throw new Error(
      "Configure the application and provide the administrator email",
    );
  const client = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
  try {
    const result = await createSuperAdminInvite(
      createPostgresExecutor(client),
      { email, sessionSecret, appUrl },
    );
    if (!result.inviteUrl)
      console.log(
        "The super administrator already exists. No changes were made.",
      );
    else {
      console.log(
        "Open this one-time invitation privately. It expires in seven days:",
      );
      // Explicit brief requirement: print the bootstrap invite, never passwords or keys.
      console.log(result.inviteUrl);
    }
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
      "Super administrator setup failed. Check the email, environment and database; credentials are not printed.",
    );
    process.exitCode = 1;
  });
}
