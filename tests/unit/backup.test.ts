import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";

const bash =
  process.platform === "win32" ? "C:/Program Files/Git/bin/bash.exe" : "bash";
const shellPath = (path: string) =>
  path
    .replaceAll("\\", "/")
    .replace(/^([A-Za-z]):/, (_, drive: string) => `/${drive.toLowerCase()}`);
describe("complete backup sets", () => {
  let root: string;
  let backups: string;
  let tools: string;
  let data: string;
  beforeAll(async () => {
    await mkdir(resolve(".cache"), { recursive: true });
    root = await mkdtemp(resolve(".cache/backup-test-"));
    backups = join(root, "backups");
    tools = join(root, "bin");
    data = join(root, "data");
    for (const directory of [backups, tools, data]) await mkdir(directory);
    await writeFile(join(data, "fixture-report.pdf"), "%PDF-fixture");
    await writeFile(join(backups, "unrelated.dump"), "preserve");
    await writeFile(
      join(tools, "pg_dump"),
      '#!/bin/sh\nprintf "%s\\n" "$*" >> "$BACKUP_TEST_LOG"\nfor argument do case "$argument" in --file=*) printf "fixture dump" > "${argument#--file=}" ;; esac; done\n',
      { mode: 0o755 },
    );
    await writeFile(
      join(tools, "pg_dumpall"),
      '#!/bin/sh\nprintf "%s\\n" "$*" >> "$BACKUP_TEST_LOG"\nif [ "${BACKUP_TEST_FAIL:-}" = yes ]; then exit 1; fi\nprintf "fixture roles"\n',
      { mode: 0o755 },
    );
    await writeFile(join(tools, "pg_restore"), "#!/bin/sh\nexit 0\n", {
      mode: 0o755,
    });
    execFileSync(bash, ["-c", 'chmod +x "$BACKUP_TEST_TOOLS"/*'], {
      env: { ...process.env, BACKUP_TEST_TOOLS: shellPath(tools) },
      windowsHide: true,
    });
  });
  afterAll(async () => {
    if (root) await rm(root, { recursive: true, force: true });
  });
  function run(fail = false) {
    return execFileSync(
      bash,
      [
        "-c",
        'export PATH="$BACKUP_TEST_TOOLS:$PATH"; exec sh "$BACKUP_TEST_SCRIPT"',
      ],
      {
        encoding: "utf8",
        windowsHide: true,
        env: {
          ...process.env,
          BACKUP_DIR: shellPath(backups),
          DATA_DIR: shellPath(data),
          BACKUP_TEST_TOOLS: shellPath(tools),
          BACKUP_TEST_SCRIPT: shellPath(resolve("deploy/backup.sh")),
          BACKUP_TEST_LOG: shellPath(join(root, "calls.log")),
          BACKUP_TEST_FAIL: fail ? "yes" : "no",
        },
      },
    );
  }
  it("preserves owners and ACLs, saves roles and data, and retains exactly fourteen complete copies", async () => {
    for (let index = 0; index < 16; index++) run();
    const sets = (await readdir(backups)).filter((entry) =>
      entry.startsWith("labsarthi-"),
    );
    expect(sets).toHaveLength(14);
    for (const name of sets)
      expect(await readdir(join(backups, name))).toEqual([
        ".complete",
        "data.tar.gz",
        "database.dump",
        "roles.sql",
      ]);
    const calls = await readFile(join(root, "calls.log"), "utf8");
    expect(calls).toContain("--roles-only");
    expect(calls).not.toMatch(/--no-owner|--no-acl/);
    const archive = join(backups, sets[0], "data.tar.gz");
    expect(
      execFileSync(bash, ["-c", 'tar -tzf "$BACKUP_TEST_ARCHIVE"'], {
        encoding: "utf8",
        windowsHide: true,
        env: { ...process.env, BACKUP_TEST_ARCHIVE: shellPath(archive) },
      }),
    ).toContain("fixture-report.pdf");
    expect(await readFile(join(backups, "unrelated.dump"), "utf8")).toBe(
      "preserve",
    );
  });
  it("does not publish a partial backup or prune completed copies when a step fails", async () => {
    const before = await readdir(backups);
    expect(() => run(true)).toThrow();
    expect(await readdir(backups)).toEqual(before);
  });
  it("mounts the data volume read-only and defaults the renderer to no sandbox", async () => {
    const compose = await readFile(resolve("deploy/compose.yaml"), "utf8");
    expect(compose.split("  backup:")[1]).toContain("labsarthi-data:/data:ro");
    expect(compose).toContain("CHROMIUM_NO_SANDBOX:-true");
  });
});
