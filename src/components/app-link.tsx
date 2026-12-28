"use client";

import { createContext, useContext, type AnchorHTMLAttributes, type ReactNode, type Ref } from "react";

const productHosts = ["labsarthi.in", "www.labsarthi.in", "app.labsarthi.in"];
const InternalLinkHosts = createContext<readonly string[]>([]);

export function LinkHostProvider({ hosts, children }: { hosts: string[]; children: ReactNode }) {
  return <InternalLinkHosts.Provider value={hosts}>{children}</InternalLinkHosts.Provider>;
}

export function opensNewTab(href: string, download?: unknown, hosts: readonly string[] = []): boolean {
  if (/^(mailto|tel):/i.test(href.trim())) return false;
  if (download !== undefined && download !== null && download !== false) return true;
  let url: URL;
  try {
    url = new URL(href, "https://labsarthi.in");
  } catch {
    return false;
  }
  if (url.pathname === "/api/wallet/export") return true;
  if (/\.pdf$|\/pdf\/?$|^\/api\/print\/|^\/api\/settings\/preview\/?$/i.test(url.pathname)) return true;
  return ["http:", "https:"].includes(url.protocol) &&
    !productHosts.includes(url.hostname) && !hosts.includes(url.hostname);
}

type LinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & { ref?: Ref<HTMLAnchorElement>; signupPolicy?: boolean };

export function AppLink({ href = "", signupPolicy, target: _target, rel: _rel, ...props }: LinkProps) {
  const hosts = useContext(InternalLinkHosts);
  const separateTab = signupPolicy || opensNewTab(href, props.download, hosts);
  return <a {...props} href={href} target={separateTab ? "_blank" : undefined} rel={separateTab ? "noopener" : undefined} />;
}
