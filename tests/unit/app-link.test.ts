import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { AppLink, opensNewTab } from "../../src/components/app-link";

it.each(["/", "/pricing", "/patients/register", "/reports/entry/123", "https://app.labsarthi.in/signup", "https://labsarthi.in/terms", "//www.labsarthi.in/login", "tel:+911234567890", "mailto:care@labsarthi.in", "#calculator", "?page=2"])("keeps %s in the same tab even if a legacy caller requests a new tab", href => {
  expect(opensNewTab(href)).toBe(false);
  expect(renderToStaticMarkup(createElement(AppLink, { href, target: "_blank", rel: "noopener" }, "Open"))).not.toContain("target=");
});
it.each(["https://wa.me/919999999999", "https://maps.google.com", "https://app.labsarthi.in.example.org/signup", "/r/token/pdf", "/api/print/receipt/123", "/api/settings/preview", "/sample.pdf?download=1"])("opens external/document destination %s safely", href => {
  const html = renderToStaticMarkup(createElement(AppLink, { href }, "Open"));
  expect(html).toContain('target="_blank"'); expect(html).toContain('rel="noopener"');
});
it("opens an explicit download with an empty download attribute in a safe new tab",()=>{
  expect(renderToStaticMarkup(createElement(AppLink,{href:"/export",download:""},"Export"))).toContain('target="_blank"');
});

it("recognizes configured hosts and preserves signup consent in a separate tab", () => {
  expect(opensNewTab("https://tenant.test/login", undefined, ["tenant.test"])).toBe(false);
  const html = renderToStaticMarkup(createElement(AppLink, { href: "/privacy", signupPolicy: true }));
  expect(html).toContain('target="_blank"');
  expect(html).toContain('rel="noopener"');
});
