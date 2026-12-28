import type { ParameterRange } from "../db/schema";

export function pickRange(
  ranges: ParameterRange[],
  patient: { ageDays: number; gender: "M" | "F" | "O" },
): ParameterRange | null {
  if (!Number.isSafeInteger(patient.ageDays) || patient.ageDays < 0)
    return null;
  const matching = ranges.filter(
    (range) =>
      range.ageMinDays <= patient.ageDays &&
      range.ageMaxDays >= patient.ageDays &&
      (range.gender === patient.gender || range.gender === "any"),
  );
  matching.sort(
    (a, b) =>
      Number(b.gender === patient.gender) -
        Number(a.gender === patient.gender) ||
      a.ageMaxDays - a.ageMinDays - (b.ageMaxDays - b.ageMinDays) ||
      a.id.localeCompare(b.id),
  );
  return matching[0] ?? null;
}

export function rangeText(range: ParameterRange | null): string {
  if (!range) return "";
  if (range.textNormal) return range.textNormal;
  if (range.low !== null && range.high !== null)
    return `${range.low} – ${range.high}`;
  if (range.low !== null) return `≥ ${range.low}`;
  if (range.high !== null) return `≤ ${range.high}`;
  return "";
}
