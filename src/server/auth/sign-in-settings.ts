import { eq } from "drizzle-orm";
import { platformSettings } from "../db/schema";
import type { Tx } from "../db/client";
import { decryptSecret } from "./crypto";
import type { OidcConfig } from "./sso";

/** Google reCAPTCHA v3. A request passes from `minScore` (0.1 to 0.9) upwards. */
export type CaptchaConfig = {
  siteKey: string;
  secretKey: string;
  minScore: number;
};
export const SIGN_IN_METHODS = [
  "google",
  "microsoft",
  "zoho",
  "company",
  "captcha",
] as const;
/** Everything the owner enters for sign-in, in the one encrypted platform setting. */
export type SignInSettings = Partial<
  Record<"google" | "microsoft" | "zoho" | "company", OidcConfig>
> & { captcha?: CaptchaConfig };

export async function readSignInSettings(tx: Tx): Promise<SignInSettings> {
  const [row] = await tx
    .select({ value: platformSettings.encryptedSso })
    .from(platformSettings)
    .where(eq(platformSettings.id, 1))
    .limit(1);
  return row?.value ? decryptSecret<SignInSettings>(row.value) : {};
}

/** CAPTCHA_DISABLED=1 is the way back in if wrong keys ever block the sign-in page. */
export function activeCaptcha(settings: SignInSettings): CaptchaConfig | null {
  const { captcha } = settings;
  return process.env.CAPTCHA_DISABLED !== "1" &&
    captcha?.siteKey &&
    captcha.secretKey
    ? captcha
    : null;
}
