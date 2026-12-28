import { stat } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

export async function verifyStandalone(workspacePath: string) {
  const modulePath = resolve(
    workspacePath,
    ".next/standalone/node_modules/next/dist/lib/metadata/get-metadata-route.js",
  );
  try {
    if (!(await stat(modulePath)).isFile()) throw new Error("Not a file");
  } catch {
    throw new Error(
      "Standalone build is incomplete: node_modules/next/dist/lib/metadata/get-metadata-route.js is missing. Check output file tracing exclusions.",
    );
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
)
  await verifyStandalone(process.cwd());
