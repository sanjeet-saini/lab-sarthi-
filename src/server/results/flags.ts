import type { ParameterRange } from "../db/schema";

export function flagValue(
  value: number,
  range: ParameterRange,
): "N" | "H" | "L" | "CH" | "CL" {
  if (!Number.isFinite(value)) throw new Error("Invalid numeric result");
  const limit = (value: string | null) =>
    value !== null && value.trim() !== "" && Number.isFinite(Number(value))
      ? Number(value)
      : null;
  const critLow = limit(range.critLow),
    critHigh = limit(range.critHigh),
    low = limit(range.low),
    high = limit(range.high);
  if (critLow !== null && value <= critLow) return "CL";
  if (critHigh !== null && value >= critHigh) return "CH";
  if (low !== null && value < low) return "L";
  if (high !== null && value > high) return "H";
  return "N";
}

/** Only assign a directional flag when the reported inequality proves it. */
export function reportedFlag(value: string, range: ParameterRange): string {
  const n = Number(value.replace(/^[<>]/, ""));
  if (value.startsWith("<")) {
    if (range.critLow !== null && n <= Number(range.critLow)) return "CL";
    if (range.low !== null && n <= Number(range.low)) return "L";
    return "";
  }
  if (value.startsWith(">")) {
    if (range.critHigh !== null && n >= Number(range.critHigh)) return "CH";
    if (range.high !== null && n >= Number(range.high)) return "H";
    return "";
  }
  return flagValue(n, range);
}
