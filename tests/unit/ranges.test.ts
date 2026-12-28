import { describe, expect, it } from "vitest";
import { pickRange } from "../../src/server/results/ranges";
import { flagValue } from "../../src/server/results/flags";
import type { ParameterRange } from "../../src/server/db/schema";
const range = (overrides: Partial<ParameterRange> = {}): ParameterRange => ({
  id: "range",
  labId: "lab",
  parameterId: "parameter",
  gender: "any",
  ageMinDays: 0,
  ageMaxDays: 73000,
  low: "13",
  high: "17",
  critLow: "7",
  critHigh: "25",
  textNormal: null,
  ...overrides,
});
describe("age and gender reference ranges", () => {
  it("pickRange picks 0-30 day band for ageDays=10", () => {
    const adult = range({ id: "adult", ageMinDays: 365, ageMaxDays: 73000 });
    const child = range({ id: "child", ageMinDays: 0, ageMaxDays: 364 });
    const newborn = range({
      id: "newborn",
      ageMinDays: 0,
      ageMaxDays: 30,
      low: "14",
      high: "22",
    });
    expect(
      pickRange([adult, child, newborn], { ageDays: 10, gender: "M" })?.id,
    ).toBe("newborn");
  });
  it("gender-specific beats any then narrowest matching age band wins", () => {
    const broadMale = range({ id: "male", gender: "M" });
    const narrowAny = range({
      id: "any-newborn",
      ageMinDays: 0,
      ageMaxDays: 30,
    });
    const narrowMale = range({
      id: "male-newborn",
      gender: "M",
      ageMinDays: 0,
      ageMaxDays: 30,
    });
    expect(
      pickRange([narrowAny, broadMale], { ageDays: 10, gender: "M" })?.id,
    ).toBe("male");
    expect(
      pickRange([narrowAny, broadMale, narrowMale], {
        ageDays: 10,
        gender: "M",
      })?.id,
    ).toBe("male-newborn");
    expect(
      pickRange([broadMale, narrowAny], { ageDays: 10, gender: "O" })?.id,
    ).toBe("any-newborn");
  });
  it("age bands include their boundaries and do not select a nonmatching gender", () => {
    expect(
      pickRange([range({ ageMinDays: 0, ageMaxDays: 30 })], {
        ageDays: 30,
        gender: "F",
      }),
    ).not.toBeNull();
    expect(
      pickRange([range({ gender: "M" })], { ageDays: 10, gender: "F" }),
    ).toBeNull();
    expect(pickRange([range()], { ageDays: -1, gender: "M" })).toBeNull();
  });
  it("flagValue 17.5 vs 13-17 is H and critical 25 is CH", () => {
    expect(flagValue(17.5, range())).toBe("H");
    expect(flagValue(25, range())).toBe("CH");
    expect(flagValue(6.9, range())).toBe("CL");
    expect(flagValue(12.9, range())).toBe("L");
    expect(flagValue(13, range())).toBe("N");
    expect(flagValue(17, range())).toBe("N");
  });
});
