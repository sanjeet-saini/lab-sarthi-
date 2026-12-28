import type { CaptchaAction } from "@/lib/recaptcha";
import { withPlatform } from "../db/tenant";
import { PublicError } from "../http-error";
import {
  activeCaptcha,
  readSignInSettings,
  type CaptchaConfig,
} from "./sign-in-settings";

type Verdict = {
  success?: boolean;
  hostname?: string;
  action?: string;
  score?: number;
};
/** Google reCAPTCHA v3: a score, never a puzzle. */
async function judge(
  config: CaptchaConfig,
  token: unknown,
  action: CaptchaAction,
  ip?: string,
): Promise<"pass" | "refused" | "unavailable"> {
  if (typeof token !== "string" || !token || token.length > 8192)
    return "refused";
  let verdict: Verdict;
  try {
    const response = await fetch(
      "https://www.google.com/recaptcha/api/siteverify",
      {
        method: "POST",
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
        body: new URLSearchParams({
          secret: config.secretKey,
          response: token,
          ...(ip && ip !== "unknown" ? { remoteip: ip } : {}),
        }),
      },
    );
    if (!response.ok) return "unavailable";
    verdict = (await response.json()) as Verdict;
  } catch {
    return "unavailable";
  }
  // Sign-in exists on the app's own address only; labs have no login domains.
  const host = new URL(process.env.APP_URL || "https://app.labsarthi.in")
    .hostname;
  const passed =
    verdict.success === true &&
    verdict.action === action &&
    verdict.hostname === host &&
    typeof verdict.score === "number" &&
    verdict.score >= config.minScore;
  console.info("Security check", {
    action,
    score: typeof verdict.score === "number" ? verdict.score : null,
    result: passed ? "pass" : "refused",
  });
  return passed ? "pass" : "refused";
}

/** Runs before any account lookup, so the answer never depends on the account. */
export async function assertCaptcha(
  token: unknown,
  action: CaptchaAction,
  ip: string,
): Promise<void> {
  const config = await withPlatform(async (tx) =>
    activeCaptcha(await readSignInSettings(tx)),
  );
  if (!config) return;
  const result = await judge(config, token, action, ip);
  if (result === "unavailable")
    throw new PublicError(
      "Security check is not available right now. Please try again.",
      503,
    );
  if (result === "refused")
    throw new PublicError(
      "We could not confirm this request. Please try again.",
    );
}

/**
 * Google answers a wrong secret like a wrong token, so only a real token from the
 * administrator's own browser proves that both keys, address and score work.
 */
export async function checkCaptchaKeys(
  config: CaptchaConfig,
  token: unknown,
): Promise<void> {
  if (!/^[\w-]{10,100}$/.test(config.siteKey) || !config.secretKey)
    throw new PublicError("Enter the site key and the secret key");
  if (
    !Number.isFinite(config.minScore) ||
    config.minScore < 0.1 ||
    config.minScore > 0.9
  )
    throw new PublicError("Enter a minimum score from 0.1 to 0.9");
  const result = await judge(config, token, "settings_check");
  if (result === "unavailable")
    throw new PublicError("Google did not answer. Try again");
  if (result === "refused")
    throw new PublicError(
      "The key test failed, so nothing was saved. Check that both keys are reCAPTCHA v3 keys for this address, or lower the minimum score.",
    );
}
