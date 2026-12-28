import { describe, expect, it } from "vitest";
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
  access,
} from "node:fs/promises";
import { resolve, join } from "node:path";
import { pruneStandalone } from "../../scripts/prune-standalone.ts";
import { verifyStandalone } from "../../scripts/verify-standalone.ts";

describe("standalone package privacy", () => {
  it("fails verification when the required Next metadata module is missing", async () => {
    await mkdir(resolve(".cache"), { recursive: true });
    const workspace = await mkdtemp(resolve(".cache/package-test-"));
    try {
      await expect(verifyStandalone(workspace)).rejects.toThrow(
        "get-metadata-route.js",
      );
      const directory = join(
        workspace,
        ".next/standalone/node_modules/next/dist/lib/metadata",
      );
      await mkdir(directory, { recursive: true });
      await writeFile(join(directory, "get-metadata-route.js"), "fixture");
      await expect(verifyStandalone(workspace)).resolves.toBeUndefined();
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  });
  it("refuses an unrecognised output directory", async () => {
    await mkdir(resolve(".cache"), { recursive: true });
    const workspace = await mkdtemp(resolve(".cache/package-test-"));
    try {
      await mkdir(join(workspace, ".next/standalone"), { recursive: true });
      await writeFile(join(workspace, ".next/standalone/.env"), "preserve");
      await expect(pruneStandalone(workspace)).rejects.toThrow();
      expect(
        await readFile(join(workspace, ".next/standalone/.env"), "utf8"),
      ).toBe("preserve");
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  });
  it("removes generated copies of private files and preserves runtime assets", async () => {
    await mkdir(resolve(".cache"), { recursive: true });
    const workspace = await mkdtemp(resolve(".cache/package-test-"));
    const output = join(workspace, ".next/standalone");
    try {
      for (const directory of [
        "mobile/artifacts",
        ".cache/e2e",
        "data",
        "tests",
        "docs",
        "qa",
        ".git",
        "public/fonts",
      ])
        await mkdir(join(output, directory), { recursive: true });
      for (const file of [
        "mobile/artifacts/preview.apk",
        ".cache/e2e/report.pdf",
        "data/patient.txt",
        "qa/mobile-matrix-report.json",
        ".env",
        ".env.local",
        "server.js",
        "public/fonts/font.ttf",
      ])
        await writeFile(join(output, file), "fixture");
      await writeFile(join(workspace, ".env"), "outside-output");
      await pruneStandalone(workspace);
      for (const path of [
        "mobile",
        ".cache",
        "data",
        "tests",
        "docs",
        "qa",
        ".git",
        ".env",
        ".env.local",
      ])
        await expect(access(join(output, path))).rejects.toThrow();
      expect(await readFile(join(output, "server.js"), "utf8")).toBe("fixture");
      expect(
        await readFile(join(output, "public/fonts/font.ttf"), "utf8"),
      ).toBe("fixture");
      expect(await readFile(join(workspace, ".env"), "utf8")).toBe(
        "outside-output",
      );
      await pruneStandalone(workspace);
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  });
});
