import { createRequire } from "node:module";
import { posix } from "node:path";
import { describe, expect, it } from "vitest";
import config from "../../next.config";

const require = createRequire(import.meta.url);
const picomatch = require("next/dist/compiled/picomatch") as (
  patterns: string | string[],
  options?: { dot?: boolean; contains?: boolean },
) => (value: string) => boolean;

// Reproduce both phases in Next's collect-build-traces on the Linux target.
// next-server patterns match raw trace paths. Route patterns are first joined
// to the project root. Both phases use contains:true.
function excludes(relativeFile: string) {
  const rules = config.outputFileTracingExcludes ?? {};
  const options = { dot: true, contains: true };
  const serverPatterns = Object.entries(rules)
    .filter(([route]) => picomatch(route)("next-server"))
    .flatMap(([, patterns]) => patterns);
  const root = "/srv/lab-sarthi";
  const routePatterns = Object.entries(rules)
    .filter(([route]) => picomatch(route, options)("/login"))
    .flatMap(([, patterns]) =>
      patterns.map((pattern) => posix.join(root, pattern)),
    );
  return (
    picomatch(serverPatterns, options)(relativeFile) ||
    picomatch(routePatterns, options)(posix.join(root, relativeFile))
  );
}

describe("standalone tracing exclusions", () => {
  it.each([
    "node_modules/next/dist/lib/metadata/get-metadata-route.js",
    "node_modules/example/data/x",
    "node_modules/example/tests/x",
    "node_modules/example/docs/x",
  ])("preserves dependency path %s", (file) => {
    expect(excludes(file)).toBe(false);
  });
  it.each([
    "mobile/artifacts/preview.apk",
    "data/x",
    "tests/x",
    "docs/x",
    "qa/failures/layout.png",
    ".cache/x",
    ".env.local",
    ".git/x",
    ".next/dev/x",
    ".next/standalone/x",
  ])("excludes repo-root path %s", (file) => {
    expect(excludes(file)).toBe(true);
  });
});
