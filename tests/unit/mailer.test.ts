import { afterEach, beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ send: vi.fn(), close: vi.fn(), create: vi.fn() }));
vi.mock("nodemailer", () => ({ default: { createTransport: mocks.create } }));
vi.mock("../../src/server/db/tenant", () => ({
  withPlatform: (callback: (tx: unknown) => unknown) => callback({
    select: () => ({ from: () => ({ where: async () => [] }) }),
  }),
}));
import { sendMail } from "../../src/server/auth/mailer";

import { emails } from "../../src/server/email/templates";
import { renderEmail } from "../../src/server/email/layout";
const fetchMock = vi.fn();
const message = { to: "Customer <customer@example.com>", content: emails.welcome("Private laboratory") };
const response = (status: number, code = "EM_104", message = "accepted") =>
  new Response(JSON.stringify({ data: [{ code, message }] }), { status });

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("ZOHO_EMAIL_API_KEY", "Zoho-enczapikey secret-test-key");
  vi.stubEnv("ZOHO_EMAIL_API_URL", "");
  vi.stubEnv("SMTP_FROM", "Sender <noreply@labsarthi.in>");
  vi.stubGlobal("fetch", fetchMock.mockReset());
  vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.create.mockReturnValue({ sendMail: mocks.send.mockResolvedValue(undefined), close: mocks.close });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

it("sends the payload, authorization, HTML and reply-to through the default API", async () => {
  fetchMock.mockResolvedValue(response(200));
  await sendMail({ ...message, replyTo: "Support <care@labsarthi.in>" });
  const [url, options] = fetchMock.mock.calls[0];
  expect(String(url)).toBe("https://cpaas.zoho.in/v1.1/email");
  expect(options.headers).toEqual({ accept: "application/json", "content-type": "application/json", authorization: "Zoho-enczapikey secret-test-key" });
  expect(options.method).toBe("POST");
  expect(JSON.parse(options.body)).toEqual({
    from: { address: "noreply@labsarthi.in", name: "Lab Sarthi" },
    to: [{ email_address: { address: "customer@example.com", name: "Customer" } }],
    subject: message.content.subject, htmlbody: renderEmail(message.content).html,
    textbody: renderEmail(message.content).text,
    reply_to: [{ address: "care@labsarthi.in", name: "Support" }],
  });
  expect(mocks.create).not.toHaveBeenCalled();
});

it("uses a custom HTTPS URL and escapes plain text for HTML", async () => {
  vi.stubEnv("ZOHO_EMAIL_API_URL", "https://mail.example/send");
  vi.stubEnv("SMTP_FROM", "");
  fetchMock.mockResolvedValue(response(202));
  await sendMail({ ...message, content: emails.welcome("<secret>&") });
  expect(String(fetchMock.mock.calls[0][0])).toBe("https://mail.example/send");
  const body = JSON.parse(fetchMock.mock.calls[0][1].body);
  expect(body.from.address).toBe("noreply@labsarthi.in");
  expect(body.htmlbody).toContain("&lt;secret&gt;&amp;");
  expect(body.reply_to).toBeUndefined();
});

it("reports 4xx provider errors without retrying", async () => {
  fetchMock.mockResolvedValue(response(400, "EM_101", "Invalid sender"));
  await expect(sendMail(message)).rejects.toThrow("status=400 code=EM_101 message=Invalid sender");
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it("rejects a 2xx response without the success code", async () => {
  fetchMock.mockResolvedValue(response(200, "EM_999", "Rejected"));
  await expect(sendMail(message)).rejects.toThrow("EM_999");
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it.each(["server", "network"])("retries %s failures twice with backoff", async (kind) => {
  if (kind === "server") fetchMock.mockResolvedValueOnce(response(503, "BUSY"));
  else fetchMock.mockRejectedValueOnce(new Error("network"));
  fetchMock.mockResolvedValueOnce(response(502, "BUSY")).mockResolvedValueOnce(response(200));
  const promise = sendMail(message);
  await vi.runAllTimersAsync();
  await promise;
  expect(fetchMock).toHaveBeenCalledTimes(3);
});

it("caps retries and never logs the key or body even when reflected by the provider", async () => {
  fetchMock.mockImplementation(async (_url, options) => {
    const body = JSON.parse(options.body);
    return response(503, "FAILED", `${options.headers.authorization} ${body.textbody}`);
  });
  const checked = expect(sendMail(message)).rejects.toThrow("status=503");
  await vi.runAllTimersAsync();
  await checked;
  expect(fetchMock).toHaveBeenCalledTimes(3);
  const logs = JSON.stringify(vi.mocked(console.error).mock.calls);
  expect(logs).not.toContain("secret-test-key");
  expect(logs).not.toContain(message.content.body);
});

it("aborts requests after ten seconds and retries twice", async () => {
  fetchMock.mockImplementation((_url, options) => new Promise((_resolve, reject) => {
    options.signal.addEventListener("abort", () => reject(new Error("aborted")));
  }));
  const checked = expect(sendMail(message)).rejects.toThrow("10s timeout");
  await vi.runAllTimersAsync();
  await checked;
  expect(fetchMock).toHaveBeenCalledTimes(3);
});

it("keeps SMTP transport and cleanup when the key is empty", async () => {
  vi.stubEnv("ZOHO_EMAIL_API_KEY", "");
  vi.stubEnv("SMTP_HOST", "smtp.example.com");
  await sendMail(message);
  expect(fetchMock).not.toHaveBeenCalled();
  expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ host: "smtp.example.com", connectionTimeout: 10_000 }));
  expect(mocks.send).toHaveBeenCalledWith(expect.objectContaining({ from: "Sender <noreply@labsarthi.in>", to: message.to, ...renderEmail(message.content) }));
  expect(mocks.close).toHaveBeenCalledTimes(1);
});
