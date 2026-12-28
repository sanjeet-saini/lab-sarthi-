import { emails } from "@/server/email/templates";
import {
  DEFAULT_PRICING_SLABS,
  DEFAULT_TRIAL_CREDIT_PAISE,
} from "@/lib/pricing";
import { getPricingSlabs } from "./wallet/pricing";
import { eq } from "drizzle-orm";
import { enquiries, platformSettings } from "./db/schema";
import { withPlatform } from "./db/tenant";
import { normalizeIndianMobile } from "../lib/phone";
import { consumeRateLimit } from "./auth/rate-limit";
import { sendMail } from "./auth/mailer";
import { PublicError } from "./http-error";
export async function getPublicPricing() {
  if (!process.env.DATABASE_URL)
    return {
      slabs: DEFAULT_PRICING_SLABS,
      trialCreditPaise: String(DEFAULT_TRIAL_CREDIT_PAISE),
    };
  return withPlatform(async (tx) => {
    const [settings] = await tx
      .select()
      .from(platformSettings)
      .where(eq(platformSettings.id, 1));
    return {
      slabs: await getPricingSlabs(tx),
      trialCreditPaise: String(
        settings?.trialCreditPaise ?? BigInt(DEFAULT_TRIAL_CREDIT_PAISE),
      ),
    };
  });
}
export async function getPublicRate() {
  return BigInt((await getPublicPricing()).slabs[0].ratePaise);
}
export async function createEnquiry(
  input: {
    name: string;
    email: string;
    phone: string;
    message: string;
    labName?: string;
    city?: string;
    preferredTime?: string;
    kind?: string;
    website?: string;
    branches?: unknown;
    expectedReports?: unknown;
    currentSoftware?: string;
  },
  ip: string,
) {
  if (input.website) return { received: true };
  const labName = typeof input.labName === "string" ? input.labName.trim() : "";
  const city = typeof input.city === "string" ? input.city.trim() : "";
  const preferredTime =
    typeof input.preferredTime === "string" ? input.preferredTime.trim() : "";
  const kind = input.kind ?? "contact";
  const preferredTimestamp = Date.parse(preferredTime + "+05:30");
  const validPreferredTime =
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(preferredTime) &&
    Number.isFinite(preferredTimestamp) &&
    new Date(preferredTimestamp + 330 * 60000).toISOString().slice(0, 16) ===
      preferredTime;
  if (
    labName.length < 2 ||
    labName.length > 160 ||
    city.length < 2 ||
    city.length > 160 ||
    !["contact", "demo", "custom_pricing"].includes(kind) ||
    preferredTime.length > 160 ||
    (kind === "demo" && !validPreferredTime)
  )
    throw new PublicError("Check your lab name, city and preferred demo time");
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const email =
    typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  const message = typeof input.message === "string" ? input.message.trim() : "";
  const phone =
    typeof input.phone === "string" ? normalizeIndianMobile(input.phone) : null;
  if (
    name.length < 2 ||
    name.length > 160 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    email.length > 254 ||
    !phone ||
    message.length < 5 ||
    message.length > 2000
  )
    throw new PublicError(
      "Check your name, email, Indian mobile number and message",
    );
  if (!(await consumeRateLimit("enquiry", ip, email)))
    throw new PublicError("Too many requests. Please try later", 429);

  const custom = kind === "custom_pricing";
  const countInput = (value: unknown) =>
    typeof value === "number"
      ? value
      : typeof value === "string" && /^\d+$/.test(value.trim())
        ? Number(value)
        : NaN;
  const branches = custom ? countInput(input.branches) : null,
    expectedReports = custom ? countInput(input.expectedReports) : null;
  const currentSoftware = custom
    ? String(input.currentSoftware ?? "").trim()
    : null;
  if (
    custom &&
    (!Number.isSafeInteger(branches) ||
      branches! < 1 ||
      branches! > 100000 ||
      !Number.isSafeInteger(expectedReports) ||
      expectedReports! < 0 ||
      expectedReports! > 2147483647 ||
      !currentSoftware ||
      currentSoftware.length > 160)
  )
    throw new PublicError(
      "Check branches, expected reports and current software (enter None if applicable)",
    );
  const lead = await withPlatform(
    async (tx) =>
      (
        await tx
          .insert(enquiries)
          .values({
            name,
            email,
            phone,
            message,
            labName,
            city,
            preferredTime: preferredTime || null,
            kind,
            branches,
            expectedReports,
            currentSoftware,
          })
          .returning()
      )[0],
  );
  await notifyLead(lead);
  return { received: true };
}

export async function notifyLead(lead: typeof enquiries.$inferSelect) {
  const recipient = process.env.LEAD_NOTIFY_EMAIL?.trim();
  if (!recipient) return;
  try {
    await sendMail({
      to: recipient,
      content: emails.lead(lead),
    });
  } catch {
    /* Stored leads remain available even if notification delivery fails. */
  }
}
