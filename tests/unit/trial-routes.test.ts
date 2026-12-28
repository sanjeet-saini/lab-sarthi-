import { afterEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST as signup } from "../../src/app/api/signup/route";
import { POST as job } from "../../src/app/api/jobs/trials/route";
// No database here: the security check, whose keys live there, counts as not configured.
vi.mock("../../src/server/auth/captcha", () => ({ assertCaptcha: async () => {} }));
afterEach(() => vi.unstubAllEnvs());
it("rejects signup from a different origin before touching the database", async () => {
  vi.stubEnv("APP_URL", "https://app.labsarthi.in");
  const result = await signup(
    new NextRequest("https://app.labsarthi.in/api/signup", {
      method: "POST",
      headers: {
        origin: "https://elsewhere.example",
        "content-type": "application/json",
      },
      body: "{}",
    }),
  );
  expect(result.status).toBe(403);
});
it("validates signup mobile at the API boundary before issuing a verification code", async () => {
  vi.stubEnv("APP_URL", "https://app.labsarthi.in");
  const result = await signup(
    new NextRequest("https://app.labsarthi.in/api/signup", {
      method: "POST",
      headers: {
        origin: "https://app.labsarthi.in",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        name: "Owner",
        labName: "Lab name",
        city: "New Delhi",
        email: "valid@example.in",
        phone: "123",
        acceptTerms: true,
      }),
    }),
  );
  expect(result.status).toBe(400);
  expect((await result.json()).error).toContain("Indian mobile");
});
it("silently accepts a signup honeypot without issuing a code or creating a lab", async () => {
  vi.stubEnv("APP_URL", "https://app.labsarthi.in");
  const result = await signup(
    new NextRequest("https://app.labsarthi.in/api/signup", {
      method: "POST",
      headers: {
        origin: "https://app.labsarthi.in",
        "content-type": "application/json",
      },
      body: JSON.stringify({ website: "bot.example" }),
    }),
  );
  expect(result.status).toBe(200);
  expect((await result.json()).requestId).toMatch(/^[\da-f-]{36}$/);
});
it("requires a configured secret and valid bearer authorization for the nightly job", async () => {
  const request = () =>
    new NextRequest("https://app.labsarthi.in/api/jobs/trials", {
      method: "POST",
      headers: { authorization: "Bearer wrong" },
    });
  vi.stubEnv("TRIAL_JOB_SECRET", "");
  expect((await job(request())).status).toBe(401);
  vi.stubEnv(
    "TRIAL_JOB_SECRET",
    "a-valid-secret-at-least-thirty-two-characters",
  );
  expect((await job(request())).status).toBe(401);
});
