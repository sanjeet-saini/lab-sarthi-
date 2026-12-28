"use client";
import { usePathname } from "next/navigation";
import { AppLink } from "./app-link";

/** Public hosts rewrite / to /marketing, so compare without that prefix. */
export function SiteNavLink({ href, match = [], children }: { href: string; match?: string[]; children: React.ReactNode }) {
  const path = (usePathname() ?? "").replace(/^\/marketing(?=\/|$)/, "") || "/";
  const current = path === href ? "page" : path.startsWith(`${href}/`) || match.includes(path) ? "true" : undefined;
  return <AppLink href={href} aria-current={current}>{children}</AppLink>;
}
