import { expect, it } from "vitest";
import { NextRequest } from "next/server";
import { assertSameOrigin, fail } from "../../src/server/http";
import { PublicError } from "../../src/server/http-error";
it("never returns SQL or bound secrets from unexpected errors", async () => {
  const r = fail(
    new Error("Failed query: insert password_hash email; params: secret"),
  );
  expect(await r.json()).toEqual({ error: "Unable to complete this request" });
});
it("only exposes deliberately public errors", async () => {
  expect(await fail(new PublicError("Permission denied", 403)).json()).toEqual({
    error: "Permission denied",
  });
});
it("blocks cross-origin JSON mutations", () => {
  process.env.APP_URL = "https://app.labsarthi.in";
  expect(() =>
    assertSameOrigin(
      new NextRequest("https://app.labsarthi.in/api/auth", {
        method: "POST",
        headers: {
          origin: "https://other.example",
          "content-type": "application/json",
        },
      }),
    ),
  ).toThrow();
});
