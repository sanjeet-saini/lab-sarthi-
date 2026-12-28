/** Fixed texts: the address carries only a short key, never a provider's own words. */
const notices = {
  denied:
    "We could not sign you in this way. Use the email address registered with your lab, or sign in with a code or password.",
  cancelled: "Sign-in was cancelled. You can try again.",
  failed: "Sign-in did not finish. Please try again.",
  unavailable: "This sign-in method is not available right now.",
} as const;
export type SsoNotice = keyof typeof notices;
export function ssoNotice(key: unknown): string {
  return typeof key === "string" && Object.hasOwn(notices, key)
    ? notices[key as SsoNotice]
    : "";
}
