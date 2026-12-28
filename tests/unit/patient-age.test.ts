import { expect, it } from "vitest";
import { currentPatientAge, ageFields } from "../../src/lib/patient-age";
it("uses the IST calendar day, including leap years, and falls back to registration for legacy ages", () => {
  const p = {
    dob: "2024-02-29",
    createdAt: new Date("2025-02-27T23:00:00Z"),
    ageDays: 8,
  };
  expect(currentPatientAge(p, new Date("2025-02-28T18:29:00Z"))).toBe(365);
  expect(currentPatientAge(p, new Date("2025-02-28T18:30:00Z"))).toBe(366);
  expect(
    currentPatientAge({ ...p, dob: null }, new Date("2025-02-28T18:30:00Z")),
  ).toBe(9);
  for (let age = 0; age < 366; age++) {
    const a = ageFields(age);
    expect(+a.years * 365 + +a.months * 30 + +a.days).toBe(age);
  }
});
