import { afterEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { WhatsAppLink } from "../../src/components/contact-links";
import { marketingConfig } from "../../src/lib/marketing-config";
afterEach(() => vi.unstubAllEnvs());
it("renders a new-tab WhatsApp link with configured number and prefilled text", () => {
  vi.stubEnv("PUBLIC_WHATSAPP_NUMBER", "919876543210");
  const html = renderToStaticMarkup(
    createElement(WhatsAppLink, { floating: true }),
  );
  expect(html).toContain("https://wa.me/919876543210?text=");
  expect(html).toContain('target="_blank"');
  expect(html).toContain('rel="noopener"');
});
it("hides every WhatsApp link when the environment value is explicitly empty", () => {
  vi.stubEnv("PUBLIC_WHATSAPP_NUMBER", "");
  expect(marketingConfig.whatsappHref).toBe("");
  expect(
    renderToStaticMarkup(createElement(WhatsAppLink, { floating: true })),
  ).toBe("");
});
