import { NextRequest, NextResponse } from "next/server";
import { publicPaths } from "@/lib/marketing-content";
import { reportSamples } from "@/lib/report-samples";
const publicRoutes = new Set([
  ...publicPaths,
  ...reportSamples.map((s) => `/report-formats/${s.slug}-report-format`),
]);
export function proxy(request: NextRequest) {
  const publicPath = request.nextUrl.pathname.replace(/\/+$/, "") || "/";
  // A dedicated lab instance has its own database and uses staff invitations.
  if (process.env.NEXT_PUBLIC_LAB_NAME) {
    if (publicPath === "/signup" || publicPath === "/api/signup")
      return new NextResponse(null, { status: 404 });
    if (publicPath === "/offline.html")
      return NextResponse.rewrite(new URL("/tenant-offline", request.url));
    const logo = process.env.NEXT_PUBLIC_LAB_LOGO;
    if (logo && /^\/[a-zA-Z0-9_/-]+\.png$/.test(logo) && publicPath !== logo &&
        /^\/mobile-icons\/(?:icon-192|icon-512|maskable-512|apple-touch-icon)\.png$/.test(publicPath))
      return NextResponse.rewrite(new URL(logo, request.url));
  }
  const knownPublicRoute = publicRoutes.has(publicPath);
  const host = (request.headers.get("host") ?? "").split(":")[0].toLowerCase();
  const legacy = (process.env.LEGACY_HOSTS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase());
  if (legacy.includes(host) && process.env.APP_URL) {
    const target = new URL(
      request.nextUrl.pathname + request.nextUrl.search,
      process.env.APP_URL,
    );
    if (target.host !== request.nextUrl.host)
      return NextResponse.redirect(target, 301);
  }
  const hosts = (process.env.MARKETING_HOSTS ?? "labsarthi.in,www.labsarthi.in")
    .split(",")
    .map((s) => s.trim().toLowerCase());
  // Accounts live on the app host only; its same-origin check refuses this page here.
  if (
    hosts.includes(host) &&
    /^\/(login|signup|auth)(\/|$)/.test(request.nextUrl.pathname) &&
    process.env.APP_URL
  ) {
    const target = new URL(
      request.nextUrl.pathname + request.nextUrl.search,
      process.env.APP_URL,
    );
    if (target.hostname !== host) return NextResponse.redirect(target, 307);
  }
  const response =
    hosts.includes(host) &&
    !/^\/(api|_next|r|auth|invite|login|signup)(\/|$)/.test(
      request.nextUrl.pathname,
    ) &&
    !["/sitemap.xml", "/robots.txt", "/favicon.ico", "/email-mark.png"].includes(
      request.nextUrl.pathname,
    ) &&
    !request.nextUrl.pathname.startsWith("/marketing") &&
    !request.nextUrl.pathname.startsWith("/fonts/")
      ? NextResponse.rewrite(
          new URL(
            (knownPublicRoute
              ? "/marketing" +
                (request.nextUrl.pathname === "/"
                  ? ""
                  : request.nextUrl.pathname)
              : "/404") + request.nextUrl.search,
            request.url,
          ),
          { status: knownPublicRoute ? 200 : 404 },
        )
      : NextResponse.next();
  response.headers.set("x-content-type-options", "nosniff");
  response.headers.set("referrer-policy", "no-referrer");
  response.headers.set("x-frame-options", "DENY");
  if (request.nextUrl.pathname.startsWith("/r/"))
    response.headers.set("cache-control", "private, no-store");
  return response;
}
export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
