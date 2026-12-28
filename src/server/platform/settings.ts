import { eq, inArray } from "drizzle-orm";
import { auditLog, labSettings, platformSettings } from "../db/schema";
import type { Tx } from "../db/client";
import { withPlatform } from "../db/tenant";
import { domainToASCII } from "node:url";
import { PublicError } from "../http-error";
import { decryptSecret, encryptSecret } from "../auth/crypto";
import type { SmtpSettings } from "../auth/mailer";
import { DEFAULT_ISSUERS, issuerAllowed, type OidcConfig } from "../auth/sso";
import { checkCaptchaKeys } from "../auth/captcha";
import {
  readSignInSettings,
  SIGN_IN_METHODS,
  type CaptchaConfig,
  type SignInSettings,
} from "../auth/sign-in-settings";
import { platformActor, validatedMoney } from "./labs";

export type PlatformSettingsInput = {
  defaultRatePaise?: bigint;
  trialCreditPaise?: bigint;
  gstDetails?: Record<string, string>;
  adminCredit?: boolean;
  resellerNegative?: boolean;
  adminImpersonate?: boolean;
  smtp?: SmtpSettings;
  sso?: Record<string, OidcConfig>;
  captcha?: CaptchaConfig & { token: string };
  removeSignIn?: string;
};
/** Validate one provider; a blank issuer or secret keeps the default or saved value. */
async function validatedProvider(
  tx: Tx,
  provider: string,
  incoming: OidcConfig,
  saved?: OidcConfig,
): Promise<OidcConfig> {
  const config: OidcConfig = {
    issuer: incoming.issuer?.trim() || DEFAULT_ISSUERS[provider] || "",
    clientId: incoming.clientId?.trim(),
    clientSecret: incoming.clientSecret?.trim() || saved?.clientSecret || "",
  };
  if (
    !["google", "microsoft", "zoho", "company"].includes(provider) ||
    !config.clientId ||
    !config.clientSecret
  )
    throw new PublicError("Check the sign-in provider settings");
  const issuer = URL.parse(config.issuer);
  if (
    issuer?.protocol !== "https:" ||
    issuer.username ||
    issuer.password ||
    issuer.search ||
    issuer.hash
  )
    throw new PublicError("Enter a valid HTTPS issuer URL");
  if (!issuerAllowed(provider, config.issuer))
    throw new PublicError("This issuer URL does not belong to the provider");
  if (provider !== "company") return config;
  const domains = [
    ...new Set(
      (incoming.domains ?? [])
        .map((domain) => domainToASCII(domain.trim().toLowerCase()))
        .filter(Boolean),
    ),
  ];
  if (
    !domains.length ||
    domains.some(
      (domain) => !/^(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)+[a-z]{2,63}$/.test(domain),
    )
  )
    throw new PublicError("Enter the email domains of your own staff");
  const [taken] = await tx
    .select({ id: labSettings.id })
    .from(labSettings)
    .where(inArray(labSettings.oidcDomain, domains))
    .limit(1);
  if (taken)
    throw new PublicError("A lab already uses one of these email domains");
  return { ...config, domains };
}
export async function updatePlatformSettings(
  userId: string,
  input: PlatformSettingsInput,
) {
  let captcha: CaptchaConfig | undefined;
  if (input.captcha) {
    // Wrong keys would lock everybody out, so test them before saving.
    const saved = await withPlatform(async (tx) => {
      await platformActor(tx, userId, undefined, "settings.edit");
      return (await readSignInSettings(tx)).captcha;
    });
    captcha = {
      siteKey: input.captcha.siteKey.trim(),
      secretKey: input.captcha.secretKey.trim() || saved?.secretKey || "",
      minScore: input.captcha.minScore,
    };
    await checkCaptchaKeys(captcha, input.captcha.token);
  }
  return withPlatform(async (tx) => {
    const actor = await platformActor(tx, userId, undefined,"settings.edit");
    const [stored] = await tx
      .select()
      .from(platformSettings)
      .where(eq(platformSettings.id, 1))
      .limit(1)
      .for("update");
    const values: Partial<typeof platformSettings.$inferInsert> = {};
    if(input.resellerNegative !== undefined) {
      values.resellerNegative=input.resellerNegative;
      await tx.insert(auditLog).values({userId,action:"settings.reseller_negative",entityId:"platform",details:{before:stored?.resellerNegative ?? false,after:input.resellerNegative}});
    }
    if (input.adminCredit !== undefined) values.adminCredit = input.adminCredit;
    if (input.adminImpersonate !== undefined)
      values.adminImpersonate = input.adminImpersonate;
    if (input.defaultRatePaise !== undefined)
      values.defaultRatePaise = validatedMoney(input.defaultRatePaise);
    if (input.trialCreditPaise !== undefined)
      values.trialCreditPaise = validatedMoney(input.trialCreditPaise);
    if (input.gstDetails !== undefined) {
      if (
        Object.values(input.gstDetails).some(
          (value) => typeof value !== "string" || value.length > 1000,
        )
      )
        throw new PublicError("Check the business details");
      values.gstDetails = input.gstDetails;
    }
    if (input.smtp !== undefined) {
      if (
        !input.smtp.host?.trim() ||
        !Number.isSafeInteger(input.smtp.port) ||
        input.smtp.port < 1 ||
        input.smtp.port > 65535 ||
        typeof input.smtp.secure !== "boolean" ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.smtp.from)
      )
        throw new PublicError("Check the email delivery settings");
      const previous = stored?.encryptedSmtp
        ? decryptSecret<SmtpSettings>(stored.encryptedSmtp)
        : undefined;
      values.encryptedSmtp = encryptSecret({
        ...input.smtp,
        password: input.smtp.password || previous?.password,
      });
    }
    if (input.sso || captcha || input.removeSignIn !== undefined) {
      const merged: SignInSettings = await readSignInSettings(tx);
      const removed = SIGN_IN_METHODS.find((m) => m === input.removeSignIn);
      if (input.removeSignIn !== undefined && !removed)
        throw new PublicError("Choose a sign-in method");
      // The staff identity service can sign in as platform staff.
      if (
        (input.sso?.company || removed === "company") &&
        actor.platformRole !== "super_admin"
      )
        throw new PublicError("Only a Super Admin can change staff sign-in", 403);
      if (removed) delete merged[removed];
      if (captcha) merged.captcha = captcha;
      for (const [provider, incoming] of Object.entries(input.sso ?? {})) {
        const key = provider as keyof Omit<SignInSettings, "captcha">;
        merged[key] = await validatedProvider(tx, key, incoming, merged[key]);
      }
      values.encryptedSso = encryptSecret(merged);
      await tx.insert(auditLog).values({
        userId,
        action: removed ? "settings.sign_in_removed" : "settings.sign_in_saved",
        entityId: "platform",
        details: {
          methods: removed
            ? [removed]
            : [...Object.keys(input.sso ?? {}), ...(captcha ? ["captcha"] : [])],
        },
      });
    }
    if (!Object.keys(values).length)
      throw new PublicError("Choose settings to update");
    await tx
      .insert(platformSettings)
      .values({ id: 1, ...values })
      .onConflictDoUpdate({ target: platformSettings.id, set: values });
    if (
      input.adminCredit !== undefined ||
      input.adminImpersonate !== undefined
    ) {
      await tx.insert(auditLog).values({
        userId,
        action: "settings.admin_access",
        entityId: "platform",
        details: {
          before: {
            adminCredit: stored?.adminCredit ?? true,
            adminImpersonate: stored?.adminImpersonate ?? false,
          },
          after: {
            adminCredit: input.adminCredit ?? stored?.adminCredit ?? true,
            adminImpersonate:
              input.adminImpersonate ?? stored?.adminImpersonate ?? false,
          },
        },
      });
    }
    return { saved: true };
  });
}
