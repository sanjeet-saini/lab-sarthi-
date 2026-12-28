export const paymentModes = [
  "Cash",
  "UPI",
  "Bank transfer",
  "Cheque",
  "Free credit",
] as const;
export function creditGst(amount: bigint, mode: string) {
  return mode === "Free credit" ? 0n : (amount * 18n + 50n) / 100n;
}

export function paymentLabel(entry: {
  type?: string;
  paymentMode?: string | null;
}) {
  if (entry.paymentMode) return entry.paymentMode;
  if (entry.type === "transfer") return "Wallet transfer";
  if (entry.type === "adjustment") return "Balance adjustment";
  return entry.type === "credit" ? "Not recorded" : "—";
}

export function resellerCreditMessage(name: string, code: string) {
  return `Under reseller ${name} (${code}) — use Login as reseller to add credit`;
}
