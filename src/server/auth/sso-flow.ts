import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import type { SsoNotice } from "@/lib/sso-notice";
import { PublicError } from "../http-error";
import { consumeRateLimit } from "./rate-limit";
import { beginOidc } from "./sso";

export type SsoFlow = {
  provider: string;
  state: string;
  verifier: string;
  nonce: string;
  email?: string;
};
const COOKIE = { name: "ls_oidc", path: "/auth" };

/** Remember the one-time values in this browser and return the provider's address. */
export async function startSso(provider: string, ip: string, email?: string) {
  if (!(await consumeRateLimit("sso-start", ip, ip, 60)))
    throw new PublicError("Too many attempts. Please try again later", 429);
  const { url, ...values } = await beginOidc(provider, email);
  const flow: SsoFlow = { provider, ...values, ...(email ? { email } : {}) };
  (await cookies()).set({
    ...COOKIE,
    value: JSON.stringify(flow),
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 600,
  });
  return url;
}

/** Single use: the values are gone after the first return, whatever its result. */
export async function takeSsoFlow(provider: string): Promise<SsoFlow | null> {
  const jar = await cookies();
  const raw = jar.get(COOKIE.name)?.value;
  jar.delete(COOKIE);
  if (!raw) return null;
  try {
    const flow = JSON.parse(raw) as SsoFlow;
    return flow.provider === provider &&
      [flow.state, flow.verifier, flow.nonce].every(
        (value) => typeof value === "string" && value.length >= 32,
      )
      ? flow
      : null;
  } catch {
    return null;
  }
}

export function appUrl(path: string, origin: string) {
  return new URL(path, process.env.APP_URL || origin);
}
export function backToLogin(notice: SsoNotice, origin: string) {
  return NextResponse.redirect(appUrl(`/login?sso=${notice}`, origin));
}
