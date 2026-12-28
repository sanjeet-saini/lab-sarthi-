import { expect, it } from "vitest";
import { passwordStrength } from "../../src/components/new-password";
it("rates a new password by the server's own minimum first", () => {
  expect(passwordStrength("")).toBe(0);
  expect(passwordStrength("Ab1!Ab1!")).toBe(1);
  expect(passwordStrength("aaaaaaaaaaaa")).toBe(2);
  expect(passwordStrength("aaaaaaaaaaaaaaaaaaaaaaaa")).toBe(2);
  expect(passwordStrength("Morning-Tea-42")).toBe(3);
});
