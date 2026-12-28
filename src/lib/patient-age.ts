const DAY = 86400000;
function istDay(date: Date) {
  return Math.floor((date.getTime() + 19800000) / DAY);
}
export function currentPatientAge(
  p: {
    dob: string | null;
    ageDays: number;
    ageRecordedAt?: Date | null;
    createdAt: Date;
  },
  now = new Date(),
) {
  if (p.dob)
    return Math.max(
      0,
      istDay(now) - Math.floor(Date.parse(p.dob + "T00:00:00Z") / DAY),
    );
  return (
    p.ageDays +
    Math.max(0, istDay(now) - istDay(p.ageRecordedAt ?? p.createdAt))
  );
}
export function ageFields(total: number) {
  const years = Math.floor(total / 365),
    months = Math.min(11, Math.floor((total % 365) / 30));
  return {
    years: String(years),
    months: String(months),
    days: String(total - years * 365 - months * 30),
  };
}
