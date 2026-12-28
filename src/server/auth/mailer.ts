import { renderEmail, type EmailContent } from "../email/layout";
import type { Tx } from "../db/client";
import nodemailer from "nodemailer";
import { eq } from "drizzle-orm";
import { platformSettings, users, labs, resellers } from "../db/schema";
import { withPlatform } from "../db/tenant";
import { decryptSecret } from "./crypto";
import { sendZohoEmail } from "../email/zoho";

export type MailMessage = {
  to: string;
  subject: string;
  text: string;
  html: string;
  replyTo?: string;
};
export type SmtpSettings = {
  host: string;
  port: number;
  secure: boolean;
  user?: string;
  password?: string;
  from: string;
};
let testTransport: ((message: MailMessage) => Promise<void>) | null = null;

export function setMailTransportForTests(transport: typeof testTransport) {
  if (process.env.NODE_ENV === "production")
    throw new Error("Test mail transport disabled");
  testTransport = transport;
}

export async function recipientCode(db: Tx, email: string) {
  const [account] = await db
    .select({ customer: labs.customerCode, reseller: resellers.resellerCode })
    .from(users)
    .leftJoin(labs, eq(labs.id, users.labId))
    .leftJoin(resellers, eq(resellers.id, users.resellerId))
    .where(eq(users.email, email.toLowerCase()));
  return account?.customer
    ? "Customer ID: " + account.customer
    : account?.reseller
      ? "Reseller ID: " + account.reseller
      : "";
}
export async function sendMail(
  input: { to: string; content: EmailContent; replyTo?: string },
  tx?: Tx,
  knownCode?: string,
): Promise<void> {
  const { content, ...envelope } = input;
  const message: MailMessage = { ...envelope, ...renderEmail(content, knownCode) };
  if (testTransport) return testTransport(message);
  if (
    process.env.NODE_ENV !== "production" &&
    process.env.LAB_SARTHI_E2E === "1" &&
    process.env.E2E_MAIL_DIR
  ) {
    const { resolve, sep } = await import("node:path");
    const { mkdir, writeFile } = await import("node:fs/promises");
    const { randomUUID } = await import("node:crypto");
    const directory = resolve(process.env.E2E_MAIL_DIR);
    const root = resolve(process.cwd(), ".cache", "e2e");
    if (!directory.startsWith(root + sep))
      throw new Error("Invalid local mail capture directory");
    await mkdir(directory, { recursive: true });
    await writeFile(
      resolve(directory, `${randomUUID()}.json`),
      JSON.stringify(message),
      { flag: "wx" },
    );
    return;
  }
  if (process.env.ZOHO_EMAIL_API_KEY?.trim()) {
    await sendZohoEmail(message);
    return;
  }
  const loadSettings = async (tx: Tx) => {
    const [row] = await tx
      .select()
      .from(platformSettings)
      .where(eq(platformSettings.id, 1));
    if (row?.encryptedSmtp)
      return decryptSecret<SmtpSettings>(row.encryptedSmtp);
    return {
      host: process.env.SMTP_HOST || "",
      port: Number(process.env.SMTP_PORT || 587),
      secure: process.env.SMTP_SECURE === "true",
      user: process.env.SMTP_USER,
      password: process.env.SMTP_PASSWORD,
      from: process.env.SMTP_FROM || "",
    } satisfies SmtpSettings;
  };
  const settings = tx
    ? await loadSettings(tx)
    : await withPlatform(loadSettings);
  if (!settings.host || !settings.from)
    throw new Error("Email delivery is not configured");
  const transport = nodemailer.createTransport({
    host: settings.host,
    port: settings.port,
    secure: settings.secure,
    auth: settings.user
      ? { user: settings.user, pass: settings.password }
      : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
  try {
    await transport.sendMail({ from: settings.from, ...message });
  } finally {
    transport.close();
  }
}
