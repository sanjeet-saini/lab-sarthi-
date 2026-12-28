import { lstat, readdir, realpath, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

// Tracing exclusions are the first defence. Remove private generated copies as
// well, including on Windows where framework glob matching can retain them.
export async function pruneStandalone(workspacePath: string) {
  const workspace = await realpath(resolve(workspacePath));
  const output = join(workspace, ".next", "standalone");
  if (
    (await realpath(output)) !== output ||
    !(await lstat(join(output, "server.js"))).isFile()
  )
    throw new Error(
      "Refusing to clean an unrecognised standalone build directory",
    );
  const privateDirectories = new Set([
    ".cache",
    "mobile",
    "data",
    "tests",
    "docs",
    "qa",
    ".git",
  ]);
  for (const entry of await readdir(output)) {
    if (
      privateDirectories.has(entry) ||
      entry === ".env" ||
      entry.startsWith(".env.")
    )
      await rm(join(output, entry), { recursive: true, force: true });
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
)
  await pruneStandalone(process.cwd());
