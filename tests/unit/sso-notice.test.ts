import { expect, it } from "vitest";
import { ssoNotice } from "../../src/lib/sso-notice";
it("shows only its own texts, never words from the address", () => {
  expect(ssoNotice("denied")).toContain("could not sign you in");
  for (const value of ["<b>x</b>", "constructor", "", undefined, ["denied"]])
    expect(ssoNotice(value)).toBe("");
});
