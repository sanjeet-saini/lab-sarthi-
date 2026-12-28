import { defineConfig } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { resolve, join } from "node:path";

process.env.E2E_RUN_ID ??= `${Date.now()}-${randomBytes(4).toString("hex")}`;
const runDirectory = resolve(".cache/e2e", process.env.E2E_RUN_ID);
for (const folder of ["mail", "data", "tmp", "downloads"])
  mkdirSync(join(runDirectory, folder), { recursive: true });
// Keep browser profiles, downloads and every test-owned temporary file in this worktree.
process.env.TEMP =
  process.env.TMP =
  process.env.TMPDIR =
    join(runDirectory, "tmp");
if (!process.env.E2E_BASE_URL) {
  const freePort = execFileSync(
    process.execPath,
    [
      "-e",
      "const net=require('node:net');const server=net.createServer();server.listen(0,'127.0.0.1',()=>{process.stdout.write(String(server.address().port));server.close();});",
    ],
    { encoding: "utf8", windowsHide: true },
  ).trim();
  if (!/^\d+$/.test(freePort))
    throw new Error("Could not reserve a free test port");
  process.env.E2E_BASE_URL = `http://127.0.0.1:${freePort}`;
}
process.env.E2E_MAIL_DIR = join(runDirectory, "mail");
process.env.E2E_ADMIN_EMAIL ??= "superadmin@labsarthi.test";
process.env.E2E_ADMIN_PASSWORD ??= "E2E-only secure password 42!";
process.env.E2E_SESSION_SECRET ??= randomBytes(48).toString("base64url");
process.env.E2E_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
process.env.E2E_SHUTDOWN_TOKEN ??= randomBytes(32).toString("base64url");
const baseURL = process.env.E2E_BASE_URL;
const port = new URL(baseURL).port;

export default defineConfig({
  globalTeardown: "./tests/e2e/teardown.ts",
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  outputDir: join(runDirectory, "results"),
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    actionTimeout: 20_000,
    navigationTimeout: 45_000,
    baseURL,
    browserName: "chromium",
    headless: true,
    viewport: { width: 1366, height: 900 },
    acceptDownloads: true,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    launchOptions: {
      downloadsPath: join(runDirectory, "downloads"),
      ...(process.env.CHROMIUM_EXECUTABLE_PATH
        ? { executablePath: process.env.CHROMIUM_EXECUTABLE_PATH }
        : {}),
    },
  },
  webServer: {
    command: `node scripts/e2e-server.mjs ${port}`,
    url: `${baseURL}/login`,
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      NODE_ENV: "development",
      NEXT_TELEMETRY_DISABLED: "1",
      LAB_SARTHI_E2E: "1",
      DATABASE_URL: `pglite://${join(runDirectory, "db").replaceAll("\\", "/")}`,
      DATA_DIR: join(runDirectory, "data"),
      E2E_ADMIN_EMAIL: process.env.E2E_ADMIN_EMAIL,
      E2E_ADMIN_PASSWORD: process.env.E2E_ADMIN_PASSWORD,
      E2E_MAIL_DIR: process.env.E2E_MAIL_DIR,
      APP_URL: baseURL,
      MARKETING_HOSTS: process.env.E2E_MARKETING_HOSTS ?? "labsarthi.test",
      SESSION_SECRET: process.env.E2E_SESSION_SECRET,
      ENCRYPTION_KEY: process.env.E2E_ENCRYPTION_KEY,
      E2E_SHUTDOWN_TOKEN: process.env.E2E_SHUTDOWN_TOKEN,
      TEMP: process.env.TEMP,
      TMP: process.env.TMP,
      TMPDIR: process.env.TMPDIR,
      ...(process.env.CHROMIUM_EXECUTABLE_PATH
        ? { CHROMIUM_EXECUTABLE_PATH: process.env.CHROMIUM_EXECUTABLE_PATH }
        : {}),
    },
  },
});
