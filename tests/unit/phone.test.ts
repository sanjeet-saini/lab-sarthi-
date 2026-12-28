import { describe, expect, it } from "vitest";
import { normalizeIndianMobile } from "../../src/lib/phone";

describe("normalizeIndianMobile", () => {
  it.each([
    ["98765 43210", "+91 9876543210"],
    ["+919876543210", "+91 9876543210"],
    ["09876543210", "+91 9876543210"],
    ["919876543210", "+91 9876543210"],
    ["5876543210", null],
    ["98765", null],
    ["+1 9876543210", null],
    ["9876543210x", null],
  ])("normalizes %s to %s", (input, expected) => {
    expect(normalizeIndianMobile(input)).toBe(expected);
  });
});
