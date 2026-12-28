import { afterEach, expect, it, vi } from "vitest";
import { emailExamples } from "@/server/email/examples";
import { emails } from "@/server/email/templates";
import { renderEmail } from "@/server/email/layout";
import { GET } from "@/app/dev/emails/route";

afterEach(() => vi.unstubAllEnvs());

it.each(Object.entries(emailExamples()))("renders both alternatives for %s", (_name, content) => {
  const { html, text } = renderEmail(content, "Customer ID: LS-C001");
  expect(html).toContain("max-width:560px");
  expect(html).toContain("display:none");
  expect(html).toContain(content.preheader);
  expect(html).toContain('src="https://labsarthi.in/email-mark.png"');
  expect(html).not.toMatch(/<pre\b|monospace/i);
  expect(html).toMatch(/href="https:\/\/wa\.me\/[^"]+"[^>]*>Chat on WhatsApp<\/a>/);
  expect(html).toContain('href="tel:+918800567676"');
  expect(html).toContain('href="mailto:care@labsarthi.in"');
  expect(html).toContain('href="https://labsarthi.in"');
  expect(text).toContain("Customer ID: LS-C001");
  expect(html).toContain("Customer ID: LS-C001");
  expect(text).not.toMatch(/<[^>]+>|&amp;|\?text=/);
  if ("action" in content) expect(text.split("\n")).toContain(content.action.href);
  if ("code" in content) {
    expect(html).toMatch(/border:1px dashed/);
    expect(html).toContain("letter-spacing:10px");
    expect(html).toContain(">" + content.code + "</td>");
    expect(text).toContain(content.code);
    expect(content.subject + content.preheader).not.toContain(content.code);
  }
});

it("escapes markup in body, lead fields and identifiers and preserves literal text in the text part", () => {
  const value = '<img src=x onerror="alert(1)"> & Sam';
  for (const content of [emails.welcome(value), emails.lead({ kind: "contact", name: value, labName: value, message: value })]) {
    const { html, text } = renderEmail(content, value);
    expect(html).not.toContain(value);
    expect(html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; Sam");
    expect(text).toContain(value);
  }
});

it("respects contact overrides and disabled contact channels", () => {
  vi.stubEnv("PUBLIC_PHONE_NUMBER", "");
  vi.stubEnv("PUBLIC_WHATSAPP_NUMBER", "");
  vi.stubEnv("PUBLIC_CONTACT_ADDRESS", "A & B");
  const { html } = renderEmail(emails.passwordChanged());
  expect(html).not.toMatch(/Chat on WhatsApp|href="tel:/);
  expect(html).toContain("A &amp; B");
});

it("lists previews, renders selected examples and disables every view in production", async () => {
  const url = "http://localhost/dev/emails";
  const list = await GET(new Request(url)).text();
  for (const key of Object.keys(emailExamples())) expect(list).toContain("?template=" + key);
  const sample = url + "?template=sign-in";
  expect(await GET(new Request(sample)).text()).toContain(">390112</td>");
  expect(GET(new Request(sample + "&format=text")).headers.get("Content-Type")).toContain("text/plain");
  expect(GET(new Request(url + "?template=missing")).status).toBe(404);
  vi.stubEnv("NODE_ENV", "production");
  for (const route of [url, sample]) expect(GET(new Request(route)).status).toBe(404);
});
