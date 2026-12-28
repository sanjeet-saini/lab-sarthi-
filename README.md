# Lab Sarthi · phase 1

One application for the lab workspace on `app.labsarthi.in`, the product website on `labsarthi.in` and `www`, and private report verification at `/r/<token>`. This worktree contains implementation and deployment examples. Claude owns deployment and live verification.

## Local checks

Use Node.js 24 LTS and the committed lockfile:

```sh
npm ci
npx tsc --noEmit
npx vitest run
npm run build
npx playwright test --workers=1
```

On Hemant's PC, acquire `E:\Tools\agent-locks\heavy.lock` before installs, builds, the full test suite and browser runs. Playwright starts its own development server on a free port and keeps its database, mail sink, temporary browser profiles and downloads below `.cache/e2e/`. It never reuses another project's server. Its development-only database and email sink cannot run with `NODE_ENV=production`.

If Chromium is not already installed on a new development machine, run `npx playwright install chromium` under the shared lock before the PDF/browser suites. Host routing uses `src/proxy.ts`, the current framework convention for the plan's middleware. Configure `LEGACY_HOSTS` only when the product-domain redirect is ready; report paths and query strings are preserved.

The build excludes private local files from tracing and then removes any generated copies of test data, reports, documentation or environment files from the standalone output. This extra packaging check also covers Windows tracing glob differences; it only operates inside the recognised `.next/standalone` build directory.

## Private configuration

Copy `.env.example` to an untracked `.env` and enter real values privately. Generate independent random values for `SESSION_SECRET` (at least 32 characters), `ENCRYPTION_KEY` (32 random bytes encoded as base64), `POSTGRES_PASSWORD` and `APP_DATABASE_PASSWORD` (at least 24 characters). Keep the session and encryption keys in the backup secrets store: rotating them invalidates invitations/sessions or makes saved provider credentials unreadable.

`DATABASE_URL` must authenticate as the restricted `app_user`. `MIGRATION_DATABASE_URL` is the privileged deploy connection. In Compose, both use host `db`, database `labsarthi`, and port `5432`; URL-encode password characters in these URLs. `APP_DATABASE_PASSWORD` must match the decoded password in `DATABASE_URL`. The application container receives no migration credentials. Database, session, email and provider secrets are never checked in.

The app uses SMTP environment values until the Super Admin saves email settings. Configure SMTP before inviting customer staff or using email-code login. Provider secrets saved through the administration screen are encrypted. SSO matches existing active accounts. Every provider must state that the email is verified: Google, Zoho and company services through `email_verified`, Microsoft through the optional claims `email` and `xms_edov`, which must be added to its app registration (ID token). Return addresses are `APP_URL/auth/{google,microsoft,zoho,company}/callback`. "Company SSO (own staff)" in the platform settings opens platform staff accounts only; a lab's own company service opens accounts of that lab only. The security check uses Google reCAPTCHA v3 (score only, no puzzle) with keys from the same settings page, registered for the host of APP_URL; `CAPTCHA_DISABLED=1` switches it off if it ever blocks sign-in. A company configuration saved by a lab owner remains pending until the Super Admin approves it through Admin → Labs → Actions → Company SSO. Saving it again returns it to pending.

## Database migrations and first Super Admin

With a private environment exported into the current process, the exact commands are:

```sh
npm run db:migrate
npm run admin:create -- admin@your-domain.in
```

Node 24 can also load the private file directly without additional tooling:

```sh
node --env-file=.env --experimental-strip-types scripts/migrate.ts
node --env-file=.env --experimental-strip-types scripts/create-super-admin.ts admin@your-domain.in
```

Migrations take a database advisory lock, run each new numbered SQL file in a transaction, and record its SHA-256 checksum. A second run is safe. An edited or missing applied migration is rejected; add a new migration instead. `app_user` cannot alter the migration journal, bypass row-level security or modify past wallet/audit rows.

The Super Admin command prints one private, seven-day invitation link as explicitly required for bootstrap. Open it directly and set the name, Indian mobile number and password. Avoid saving its output in shared logs. Re-running for an activated Super Admin changes nothing; an existing ordinary account is never promoted. Re-running for a still-pending invitation issues a fresh link and invalidates the old invitation.

## Container preparation and operator commands

The image builds the standalone application, installs its locked Chromium revision and system dependencies, includes the licensed Noto Sans/Devanagari fonts, and runs as UID/GID 10001. PostgreSQL 16 and the app use dedicated named volumes. Only the app is bound to `127.0.0.1:4310`; PostgreSQL has no host port. Limits are 1536 MB for the app and 1024 MB for PostgreSQL.

These commands are for Claude/the deployment operator; they have not been run against a server:

```sh
podman compose --env-file .env -f deploy/compose.yaml build app
podman compose --env-file .env -f deploy/compose.yaml up -d db
sh deploy/migrate.sh
podman compose --env-file .env -f deploy/compose.yaml run --rm app node --experimental-strip-types scripts/create-super-admin.ts admin@your-domain.in
podman compose --env-file .env -f deploy/compose.yaml up -d app
```

`deploy/migrate.sh` defaults to Podman. Set `CONTAINER_ENGINE=docker` for Docker Compose. The app's persistent `/data` volume holds uploads, generated reports and temporary files. Keep it writable by UID/GID 10001. Reports are served through token-validated routes. Chromium defaults to `CHROMIUM_NO_SANDBOX=true` because Podman UID 10001 cannot create a user namespace. Report pages are self-generated, offline and JavaScript-disabled, with external requests blocked. Set `CHROMIUM_NO_SANDBOX=false` to enable Chromium's internal sandbox on a compatible host.

Apply `deploy/apache-labsarthi.conf` as an example include inside the hosting panel's existing SSL virtual hosts. Keep `Host` intact for app/marketing routing, overwrite `X-Real-IP` as shown, and retain certificate renewal routes. DNS, certificates, Apache validation/reload and live tests belong to Claude.

## Nightly backup

Set `BACKUP_HOST_DIR` to a dedicated persistent backup directory. Run once to verify it, then have the operator schedule this command nightly (for example, 02:15 Asia/Kolkata) using an absolute checkout path:

```sh
podman compose --env-file /path/to/labsarthi/.env -f /path/to/labsarthi/deploy/compose.yaml run --rm backup
```

Each completed `labsarthi-<UTC timestamp>-<suffix>/` backup contains `database.dump` with owners and ACLs, `roles.sql` from `pg_dumpall --roles-only`, and `data.tar.gz` from the read-only `/data` volume. The script verifies both archives, publishes complete sets atomically and retains the newest 14 copies. A failed step preserves completed copies. Existing unmarked files are retained. Keep these sets and the matching private encryption/session configuration in an access-controlled off-server location. The roles dump contains password hashes.

## Restore

Use PostgreSQL 16 and a fresh restore instance. The following operator commands create isolated database/data volumes. Choose unused container, network and volume names. Set `BACKUP_SET` to one complete backup directory and enter a temporary restore-administrator password privately.

```sh
BACKUP_SET=/absolute/path/to/labsarthi-YYYYMMDDTHHMMSSZ-suffix
read -r -s -p 'Temporary restore administrator password: ' RESTORE_DB_PASSWORD
export RESTORE_DB_PASSWORD
podman network create labsarthi-restore
podman volume create labsarthi-restore-pg
podman volume create labsarthi-restore-data
podman run -d --name labsarthi-restore-db --network labsarthi-restore \
  -e POSTGRES_USER=restore_admin -e POSTGRES_DB=labsarthi \
  -e POSTGRES_PASSWORD="$RESTORE_DB_PASSWORD" \
  -v labsarthi-restore-pg:/var/lib/postgresql/data postgres:16-bookworm
until podman exec labsarthi-restore-db pg_isready -U restore_admin -d labsarthi; do sleep 2; done
```

Restore roles before the database so object ownership and ACLs can be restored. The fresh cluster uses `restore_admin` as its bootstrap role, allowing the source cluster's `postgres` role to be recreated.

```sh
podman exec -i labsarthi-restore-db psql -U restore_admin -d labsarthi -v ON_ERROR_STOP=1 < "$BACKUP_SET/roles.sql"
podman exec -i labsarthi-restore-db pg_restore -U restore_admin -d labsarthi --exit-on-error < "$BACKUP_SET/database.dump"
podman run --rm --network none --user 0 \
  -v "$BACKUP_SET:/backup:ro" -v labsarthi-restore-data:/data \
  postgres:16-bookworm sh -c 'tar -xzpf /backup/data.tar.gz -C /data && chown -R 10001:10001 /data'
```

Re-run the runtime role and grants step on the restored database, including the append-only and migration-journal restrictions.

```sh
podman exec -i labsarthi-restore-db psql -U restore_admin -d labsarthi -v ON_ERROR_STOP=1 <<'SQL'
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_user') THEN
    CREATE ROLE app_user LOGIN;
  END IF;
END $$;
ALTER ROLE app_user LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
GRANT USAGE ON SCHEMA public TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_user;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app_user;
REVOKE UPDATE, DELETE ON wallet_ledger, audit_log FROM app_user;
REVOKE ALL ON schema_migrations FROM app_user;
SQL
```

Prepare the restore application's private environment with the original encryption/session keys. Set `MIGRATION_DATABASE_URL` to the restored privileged connection, `DATABASE_URL` to its `app_user` connection, and `APP_DATABASE_PASSWORD` to the matching private password. Attach the restore application to `labsarthi-restore` and mount `labsarthi-restore-data` at `/data`. Apply pending migrations and reset the runtime password using the migration command.

```sh
podman run --rm --network labsarthi-restore --env-file /private/restore.env \
  --entrypoint node labsarthi:local --experimental-strip-types scripts/migrate.ts
podman run -d --name labsarthi-restore-app --network labsarthi-restore \
  --env-file /private/restore.env -p 127.0.0.1::3000 \
  -v labsarthi-restore-data:/data labsarthi:local
podman port labsarthi-restore-app 3000
```

Verify login, tenant isolation, wallet history, a complete case, existing report links and PDF downloads on the restore instance before switching traffic. A missing PDF regenerates from its approved snapshot. Revoking a report returns the case to review, and re-approval issues a new token while the old token remains unavailable.

## Acceptance boundaries

The catalogue's reference ranges are editable starting values. A pathologist must review them and the lab's actual test prices before patient use. Trial credit, per-test rates, branding, licence information, signatories and letterhead details remain operator inputs. Tests priced at zero incur no wallet charge. Phase 2 features listed in the spec are intentionally absent.

Email-code requests return the same generic registered-email message for known and unknown identifiers. Delivery runs asynchronously and logs failures without account details. Login failure limits use a 15-minute window with 10 failures per identifier/IP pair, 100 per IP and 20 per identifier. A successful login clears its pair counter. Approved snapshots remain immutable. Revocation permits a fresh approval and token while retaining the superseded row. A failed PDF preparation retries the same prepared report.
