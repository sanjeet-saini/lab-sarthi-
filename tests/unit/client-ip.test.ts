import { expect, it } from "vitest";
import { NextRequest } from "next/server";
import { clientIp } from "../../src/server/http";
const from = (headers: Record<string, string>) =>
  clientIp(new NextRequest("https://app.labsarthi.test/", { headers }));
it("counts each visitor by the address the proxy saw, not by one they typed", () => {
  expect(from({ "x-forwarded-for": "203.0.113.7" })).toBe("203.0.113.7");
  expect(
    from({ "x-forwarded-for": "1.1.1.1, 203.0.113.7", "x-real-ip": "2.2.2.2" }),
  ).toBe("203.0.113.7");
  expect(from({ "x-real-ip": "198.51.100.1" })).toBe("198.51.100.1");
  expect(from({})).toBe("unknown");
});
