export function formatINR(paise: bigint | number): string {
  const n = BigInt(paise);
  const absolute = n < 0n ? -n : n;
  return `${n < 0n ? "-" : ""}₹${(absolute / 100n).toLocaleString("en-IN")}.${(absolute % 100n).toString().padStart(2, "0")}`;
}
export function parsePaise(value: string): bigint {
  if (!/^\d+(\.\d{1,2})?$/.test(value)) throw new Error("Enter a valid amount");
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
}
