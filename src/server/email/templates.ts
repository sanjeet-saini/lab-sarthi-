import { marketingConfig } from "@/lib/marketing-config";
import { formatINR } from "@/lib/money";
import type { enquiries } from "../db/schema";
import type { EmailContent } from "./layout";

function action(label: string, path: string) {
  return { label, href: new URL(path, process.env.APP_URL || marketingConfig.appUrl).href };
}
const openApp = () => action("Open Lab Sarthi", "/login");
const wallet = () => action("Open your wallet", "/settings/wallet");
const codeNote = "If you didn't request this, you can ignore this email — your account is safe. Never share this code with anyone, including our team.";

type Lead = Partial<typeof enquiries.$inferSelect> & { kind: string };
const leadFields = {
  name: "Name", labName: "Laboratory", city: "City", email: "Email", phone: "Phone",
  preferredTime: "Preferred time", branches: "Branches", expectedReports: "Expected reports",
  currentSoftware: "Current software", message: "Message",
} as const;

export const emails = {
  signIn: (code: string) => ({
    subject: "Your Lab Sarthi sign-in code", eyebrow: "Sign-in code", heading: "Use this code to sign in",
    preheader: "Your sign-in code is inside. It expires in 10 minutes.",
    body: "Enter this code on the Lab Sarthi sign-in page to continue.", code, action: openApp(), note: codeNote,
    reason: "You received this email because someone requested a sign-in code for your Lab Sarthi account.",
  }),
  trialVerification: (code: string) => ({
    subject: "Verify your Lab Sarthi free trial", eyebrow: "Email verification", heading: "Verify your email to start your trial",
    preheader: "Your verification code expires in 10 minutes.", body: "Enter this code on the sign-up page. Your laboratory is created only after verification.",
    code, note: codeNote,
  }),
  invitation: (token: string) => ({
    subject: "Your Lab Sarthi invitation", eyebrow: "Invitation", heading: "Welcome to Lab Sarthi",
    preheader: "Set up your profile and choose a password.", body: "Set up your profile and password to access your account.",
    action: action("Set your password", "/invite/" + encodeURIComponent(token)), note: "This invitation expires in seven days. Please keep the link private.",
  }),
  reset: (token: string) => ({
    subject: "Reset your Lab Sarthi password", eyebrow: "Account security", heading: "Choose a new password",
    preheader: "Your single-use password reset link is inside.", body: "Use the button below to choose a new password for your account.",
    action: action("Reset your password", "/reset/" + encodeURIComponent(token)), note: "This link expires in seven days. If you didn't request it, contact support.",
  }),
  passwordChanged: () => ({
    subject: "Your Lab Sarthi password was changed", eyebrow: "Account security", heading: "Your password has changed",
    preheader: "Your previous sessions have been signed out.", body: "An administrator set a new password for your account. Your previous sessions have been signed out.",
    action: openApp(), note: "Contact support immediately if this change was unexpected.",
  }),
  welcome: (labName: string) => ({
    subject: "Welcome to your Lab Sarthi trial", eyebrow: "Free trial", heading: "Your laboratory is ready",
    preheader: "Your seven-day free trial has started.", body: `Your seven-day free trial for ${labName} has started. Sign in to get started.`, action: openApp(),
  }),
  trialReminder: (days: number) => ({
    subject: `Your Lab Sarthi trial has ${days} days left`, eyebrow: "Trial reminder", heading: `Your free trial has ${days} days left`,
    preheader: "Recharge your wallet to keep creating reports.", body: "Recharge your wallet to keep creating reports after your trial ends. Existing reports remain available.", action: wallet(),
  }),
  trialExpired: () => ({
    subject: "Your Lab Sarthi trial has ended", eyebrow: "Trial update", heading: "Your trial has ended",
    preheader: "Your existing reports and patient links remain available.", body: "Recharge your wallet to continue. Existing reports and patient links remain available.", action: wallet(),
  }),
  lead: (lead: Lead) => ({
    subject: "New Lab Sarthi " + lead.kind.replaceAll("_", " "), eyebrow: lead.kind === "trial_signup" ? "Verified sign-up" : "New enquiry",
    heading: lead.kind === "trial_signup" ? "A laboratory started a free trial" : "A new enquiry has arrived",
    preheader: "View the request and contact details.", body: "A new request is available in Admin > Leads.",
    details: (Object.keys(leadFields) as (keyof typeof leadFields)[]).flatMap(key => {
      const value = lead[key];
      return value === null || value === undefined || value === "" ? [] : [leadFields[key] + ": " + value];
    }),
    action: action("View leads", "/admin/leads"),
  }),
  resellerUnfunded: (lab: { name: string; customerCode: string }, balancePaise: bigint, buyPaise: bigint) => ({
    subject: "Your reseller wallet needs a top-up", eyebrow: "Wallet alert", heading: "Your reseller wallet needs a top-up",
    preheader: "A laboratory report was blocked because your wallet has insufficient credit.",
    body: `A report for ${lab.name} (Customer ID: ${lab.customerCode}) was blocked because your reseller wallet has insufficient credit.`,
    details: [`Current reseller balance: ${formatINR(balancePaise)}`, `Buy rate needed for this report: ${formatINR(buyPaise)}`],
    action: action("Add credit", "/admin/wallets"),
  }),
  lowBalance: (balance: string) => ({
    subject: "Your Lab Sarthi wallet balance is low", eyebrow: "Wallet alert", heading: "Your wallet balance is low",
    preheader: "Check your remaining credit.", body: `Your remaining balance is ${balance}. Recharge your wallet to keep creating reports.`, action: wallet(),
  }),
  creditReceipt: (amount: string, walletId: string, entryId: string) => ({
    subject: "Your Lab Sarthi credit receipt", eyebrow: "Wallet receipt", heading: "Credit added to your wallet",
    preheader: "Your wallet credit receipt is available.", body: `Your wallet was credited with ${amount}.`,
    action: action("View credit receipt", "/api/wallet/export?" + new URLSearchParams({ wallet: walletId, receipt: entryId })),
  }),
} satisfies Record<string, (...args: never[]) => EmailContent>;
