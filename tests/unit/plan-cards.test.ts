import { expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PricingContent } from "../../src/components/marketing-content";
import { DEFAULT_PRICING_SLABS } from "../../src/lib/pricing";
it("renders exactly Starter, Growth, Pro and Custom, all features included and three signup links", () => {
  const html = renderToStaticMarkup(
    createElement(PricingContent, {
      slabs: DEFAULT_PRICING_SLABS,
      trialCreditPaise: "10000",
    }),
  );
  expect(html.match(/data-testid="plan-card"/g)).toHaveLength(4);
  for (const name of ["Starter", "Growth", "Pro", "Custom"])
    expect(html).toContain(`<h2>${name}</h2>`);
  expect(html.match(/All features included/g)).toHaveLength(4);
  expect(html.match(/href="https:\/\/app.labsarthi.in\/signup"/g)).toHaveLength(
    3,
  );
  expect(html).toContain('href="/pricing/custom"');
  expect(html).toContain("1,875.00");
  for (const price of ['"price":"1.00"', '"price":"0.75"', '"price":"0.50"']) expect(html).toContain(price);
});
