import { test, expect } from "@playwright/test";
import { assertLinkTargets } from "./mobile-checks";
import { publicPaths } from "../../src/lib/marketing-content";
import { reportSamples } from "../../src/lib/report-samples";

const paths = [
  ...publicPaths,
  ...reportSamples.map((s) => `/report-formats/${s.slug}-report-format`),
];
// Run with E2E_MARKETING_HOSTS=127.0.0.1 so these exercise the public-host rewrites.
test("all public routes return 200 with unique titles, canonical and OG tags, and appear in the sitemap", async ({
  page,
  request,
}) => {
  test.setTimeout(240_000);
  const titles = new Set<string>();
  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.status()).toBe(200);
  const xml = await sitemap.text();
  for (const path of paths) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(200);
    const title = await page.title();
    expect(title.length).toBeGreaterThan(10);
    expect(titles.has(title), `Duplicate title for ${path}`).toBe(false);
    titles.add(title);
    const canonical = `https://labsarthi.in${path}`;
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      "href",
      canonical,
    );
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute(
      "content",
      canonical,
    );
    const description = await page
      .locator('meta[name="description"]')
      .getAttribute("content");
    expect(
      description?.trim().length ?? 0,
      `Missing description for ${path}`,
    ).toBeGreaterThan(10);
    await assertLinkTargets(page);
    expect(xml, path).toContain(`<loc>${canonical}</loc>`);
  }
  expect(titles.size).toBe(paths.length);
  const robots = await request.get("/robots.txt");
  expect(await robots.text()).toContain("https://labsarthi.in/sitemap.xml");
});

test("pricing calculator uses marginal totals", async ({ page }) => {
  await page.goto("/pricing");
  await expect(page.getByTestId("plan-card")).toHaveCount(4);
  for (const name of ["Starter", "Growth", "Pro", "Custom"])
    await expect(
      page.getByTestId("plan-card").getByRole("heading", { name, exact: true }),
    ).toBeVisible();
  for (const [reports, total, average] of [
    [400, "400.00", "1.00"],
    [500, "500.00", "1.00"],
    [501, "500.75", "1.00"],
    [2500, "1,875.00", "0.75"],
  ] as const) {
    await page
      .getByLabel("Reports per month", { exact: true })
      .fill(String(reports));
    await expect(page.getByTestId("monthly-total")).toContainText(total);
    await expect(page.getByTestId("average-rate")).toContainText(average);
  }
});

test("WhatsApp follows contact configuration and uses a safe new-tab link", async ({
  page,
}) => {
  await page.goto("/pricing");
  const number =
    process.env.PUBLIC_WHATSAPP_NUMBER === undefined
      ? "918800567676"
      : process.env.PUBLIC_WHATSAPP_NUMBER.trim();
  const links = page.locator('a[href^="https://wa.me/"]');
  if (!number) {
    await expect(links).toHaveCount(0);
    return;
  }
  await expect(page.locator(".site-whatsapp-float")).toBeAttached();
  for (const link of await links.all()) {
    await expect(link).toHaveAttribute(
      "href",
      new RegExp(`^https://wa.me/${number}\\?text=`),
    );
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", "noopener");
  }
});

test("custom pricing enquiry validates mobile and stores a lead visible to Super Admin", async ({
  page,
  request,
  browser,
}) => {
  const email = `custom-${Date.now()}@example.in`;
  await page.goto("/pricing/custom");
  await page.getByLabel("Your name", { exact: true }).fill("Custom pricing QA");
  await page
    .getByLabel("Lab name", { exact: true })
    .fill("Custom QA laboratory");
  await page.getByLabel("Indian mobile", { exact: true }).fill("123");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("City", { exact: true }).fill("New Delhi");
  await page.getByLabel("Number of branches", { exact: true }).fill("3");
  await page
    .getByLabel("Expected reports per month", { exact: true })
    .fill("2500");
  await page.getByLabel("Current software", { exact: true }).fill("None");
  await page
    .getByLabel("Message", { exact: true })
    .fill("Please discuss custom pricing for our branches.");
  await page.getByRole("button", { name: "Send enquiry" }).click();
  expect(
    await page
      .getByLabel("Indian mobile", { exact: true })
      .evaluate((i: HTMLInputElement) => i.checkValidity()),
  ).toBe(false);
  const bad = await request.post("/api/enquiry", {
    headers: { origin: process.env.E2E_BASE_URL! },
    data: {
      name: "Custom QA",
      labName: "Custom QA lab",
      email,
      city: "New Delhi",
      phone: "123",
      message: "Please discuss custom rates",
      kind: "custom_pricing",
      branches: 3,
      expectedReports: 2500,
      currentSoftware: "None",
    },
  });
  expect(bad.status()).toBe(400);
  await page.getByLabel("Indian mobile", { exact: true }).fill("9876543210");
  await page.getByRole("button", { name: "Send enquiry" }).click();
  await expect(page.getByRole("status")).toHaveText(
    "Thank you. Your enquiry is with our team.",
  );
  const adminContext = await browser.newContext({
    baseURL: process.env.E2E_BASE_URL,
  });
  try {
    const admin = await adminContext.newPage();
    const { signInAdmin } = await import("./helpers");
    await signInAdmin(admin);
    const inbox = await admin.request.get("/admin/leads", {
      headers: { host: "app.labsarthi.in" },
    });
    expect(inbox.status()).toBe(200);
    expect(await inbox.text()).toContain(email);
  } finally {
    await adminContext.close();
  }
});

test("contact form rejects an invalid mobile and accepts a valid enquiry", async ({
  page,
  request,
}) => {
  await page.goto("/contact");
  await page.getByLabel("Your name", { exact: true }).fill("Website enquiry");
  await page.getByLabel("Lab name", { exact: true }).fill("QA laboratory");
  await page.getByLabel("Indian mobile", { exact: true }).fill("1234567890");
  await page.getByLabel("Email", { exact: true }).fill("website-qa@example.in");
  await page.getByLabel("City", { exact: true }).fill("Mathura");
  await page
    .getByLabel("Message", { exact: true })
    .fill("Please arrange a demonstration of the workflow.");
  await page.getByRole("button", { name: "Send enquiry" }).click();
  expect(
    await page
      .getByLabel("Indian mobile", { exact: true })
      .evaluate((input: HTMLInputElement) => input.checkValidity()),
  ).toBe(false);
  const invalid = await request.post("/api/enquiry", {
    headers: { origin: process.env.E2E_BASE_URL! },
    data: {
      name: "Website enquiry",
      labName: "QA laboratory",
      city: "Mathura",
      email: "website-qa@example.in",
      phone: "1234567890",
      message: "Invalid phone check",
    },
  });
  expect(invalid.status()).toBe(400);
  await page
    .getByLabel("Indian mobile", { exact: true })
    .fill("+91 9876543210");
  const saved = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/enquiry") &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Send enquiry" }).click();
  expect((await saved).status()).toBe(200);
  await expect(page.getByRole("status")).toHaveText(
    "Thank you. Your enquiry is with our team.",
  );
});

for (const width of [320, 768, 1366, 1920, 2560]) {
  for (const colorScheme of ["light", "dark"] as const) {
    test(`all public pages fit ${width}px in ${colorScheme} mode`, async ({
      page,
    }) => {
      test.setTimeout(240_000);
      await page.setViewportSize({ width, height: 1000 });
      await page.emulateMedia({ colorScheme });
      for (const path of paths) {
        await page.goto(path);
        await page.evaluate(() => document.fonts.ready);
        const dimensions = await page.evaluate(() => ({
          width: document.documentElement.clientWidth,
          content: document.documentElement.scrollWidth,
        }));
        expect(
          dimensions.content,
          `${path} overflows at ${width}px`,
        ).toBeLessThanOrEqual(dimensions.width);
        await page.evaluate(() => {
          document.body.style.zoom = "1.5";
        });
        expect(
          await page.evaluate(
            () =>
              document.documentElement.scrollWidth <=
              document.documentElement.clientWidth,
          ),
          `${path} overflows at 150% zoom`,
        ).toBe(true);
        await page.evaluate(() => {
          document.body.style.zoom = "1";
        });
      }
      await page.goto("/features");
      if (width < 1024) await page.getByRole("button", {name:"Open menu",exact:true}).click();
      await page
        .getByRole("navigation")
        .getByText("Features", { exact: true })
        .click();
      await page
        .getByLabel("Search features", { exact: true })
        .fill("collection");
      await expect(
        page
          .locator(".site-menu[open]")
          .getByRole("link", { name: "Sample collection", exact: true }),
      ).toBeVisible();
      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth <=
            document.documentElement.clientWidth,
        ),
      ).toBe(true);
    });
  }
}

test("unknown pages show a branded 404", async ({ page }) => {
  const response = await page.goto("/this-page-does-not-exist");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator("body")).toContainText(/Lab Sarthi/i);
});
