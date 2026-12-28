import type { NextConfig } from "next";
const privateFiles = [
  "./.cache/**/*",
  "./mobile/**/*",
  "./data/**/*",
  "./tests/**/*",
  "./docs/**/*",
  "./qa/**/*",
  "./.env*",
  "./.git/**/*",
  "./.next/dev/**/*",
  "./.next/standalone/**/*",
];
const config: NextConfig = {
  output: "standalone",
  // Route exclusions are resolved from the project root. Do not also apply
  // these to next-server: its raw contains:true matcher treats data as metadata.
  outputFileTracingExcludes: {
    "/*": privateFiles,
  },
  outputFileTracingIncludes: { "/*": ["./public/fonts/*.ttf"] },
  experimental: { proxyClientMaxBodySize: '21mb', cpus: 1, authInterrupts: true },
  serverExternalPackages: [
    "@node-rs/argon2",
    "playwright-core",
    "@electric-sql/pglite",
  ],
  poweredByHeader: false,
  devIndicators: false,
  logging: { incomingRequests: false },
};
export default config;
