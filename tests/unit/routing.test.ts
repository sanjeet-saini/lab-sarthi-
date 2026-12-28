import { afterEach, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "../../src/proxy";

const original = {
  marketing: process.env.MARKETING_HOSTS,
  legacy: process.env.LEGACY_HOSTS,
  app: process.env.APP_URL,
};
afterEach(() => {
  for (const [key, value] of Object.entries({
    MARKETING_HOSTS: original.marketing,
    LEGACY_HOSTS: original.legacy,
    APP_URL: original.app,
  })) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});
it("marketing host serves the public site while the app host keeps the workspace", () => {
  process.env.MARKETING_HOSTS = "labsarthi.in,www.labsarthi.in";
  const marketing = proxy(
    new NextRequest("https://labsarthi.in/", {
      headers: { host: "labsarthi.in" },
    }),
  );
  expect(marketing.headers.get("x-middleware-rewrite")).toBe(
    "https://labsarthi.in/marketing",
  );
  expect(
    proxy(
      new NextRequest("https://app.labsarthi.in/", {
        headers: { host: "app.labsarthi.in" },
      }),
    ).headers.get("x-middleware-rewrite"),
  ).toBeNull();
});
it("legacy host redirect preserves stable private report paths", () => {
  process.env.LEGACY_HOSTS = "lab.tgis.in";
  process.env.APP_URL = "https://app.labsarthi.in";
  const response = proxy(
    new NextRequest(
      "https://lab.tgis.in/r/AAAAAAAAAAAAAAAAAAAAAA/pdf?download=1",
      { headers: { host: "lab.tgis.in" } },
    ),
  );
  expect(response.status).toBe(301);
  expect(response.headers.get("location")).toBe(
    "https://app.labsarthi.in/r/AAAAAAAAAAAAAAAAAAAAAA/pdf?download=1",
  );
});
it("rewrites public subpages and leaves the app host routes intact", () => {
  process.env.MARKETING_HOSTS = "labsarthi.in";
  for (const path of [
    "/pricing",
    "/features/sample-collection",
    "/report-formats/cbc-report-format",
    "/contact",
  ]) {
    expect(
      proxy(
        new NextRequest(`https://labsarthi.in${path}`, {
          headers: { host: "labsarthi.in" },
        }),
      ).headers.get("x-middleware-rewrite"),
    ).toBe(`https://labsarthi.in/marketing${path}`);
    expect(
      proxy(
        new NextRequest(`https://app.labsarthi.in${path}`, {
          headers: { host: "app.labsarthi.in" },
        }),
      ).headers.get("x-middleware-rewrite"),
    ).toBeNull();
  }
  for (const path of [
    "/api/enquiry",
    "/sitemap.xml",
    "/robots.txt",
    "/fonts/NotoSans.ttf",
  ])
    expect(
      proxy(
        new NextRequest(`https://labsarthi.in${path}`, {
          headers: { host: "labsarthi.in" },
        }),
      ).headers.get("x-middleware-rewrite"),
    ).toBeNull();
});
it("patient report routes prevent caching and cross-site referrer disclosure", () => {
  const response = proxy(
    new NextRequest("https://app.labsarthi.in/r/AAAAAAAAAAAAAAAAAAAAAA", {
      headers: { host: "app.labsarthi.in" },
    }),
  );
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(response.headers.get("referrer-policy")).toBe("no-referrer");
});
it("unknown marketing URLs return a real 404 while retaining the branded marketing layout", () => {
  process.env.MARKETING_HOSTS = "labsarthi.in";
  const response = proxy(
    new NextRequest("https://labsarthi.in/unknown-page", {
      headers: { host: "labsarthi.in" },
    }),
  );
  expect(response.status).toBe(404);
  expect(response.headers.get("x-middleware-rewrite")).toBe(
    "https://labsarthi.in/404",
  );
  const app = proxy(
    new NextRequest("https://app.labsarthi.in/unknown-page", {
      headers: { host: "app.labsarthi.in" },
    }),
  );
  expect(app.headers.get("x-middleware-rewrite")).toBeNull();
});
it("sends sign-in and sign-up from the marketing host to the app host", () => {
  process.env.MARKETING_HOSTS = "labsarthi.in,www.labsarthi.in";
  process.env.APP_URL = "https://app.labsarthi.in";
  const visit = (host: string, path: string) =>
    proxy(new NextRequest(`https://${host}${path}`, { headers: { host } }));
  for (const path of ["/login", "/login/password?sso=failed", "/signup", "/auth/google/redirect"]) {
    const response = visit("labsarthi.in", path);
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(`https://app.labsarthi.in${path}`);
  }
  expect(visit("app.labsarthi.in", "/login").status).toBe(200);
  expect(visit("labsarthi.in", "/pricing").status).toBe(200);
});
