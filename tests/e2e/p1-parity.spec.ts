import { test, expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import {
  createLab,
  signInAdmin,
  invitationFor,
  OWNER_PASSWORD,
} from "./helpers";
test.use({ viewport: { width: 360, height: 800 } });
async function sidebar(page: Page, allowed: string[], denied: string[]) {
  // A successful sign-in can still be navigating through /dashboard when the header appears.
  const ready = page.waitForResponse(r => r.url().endsWith("/api/auth/session") && r.ok());
  await page.reload();
  await ready;
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await page.getByRole("button", { name: "Open navigation" }).click();
  for (const href of allowed)
    await expect(nav.locator('a[href="' + href + '"]')).toBeVisible();
  for (const href of denied)
    await expect(nav.locator('a[href="' + href + '"]')).toHaveCount(0);
  await page.getByRole("button", { name: "Close menu", exact: true }).click();
}
test("per-role navigation and HTTP permissions on phones", async ({
  page: admin,
  browser,
}) => {
  test.setTimeout(240000);
  await signInAdmin(admin);
  await sidebar(admin, ["/admin/labs", "/admin/resellers", "/admin/users"], []);
  const options = {
      baseURL: process.env.E2E_BASE_URL,
      viewport: { width: 360, height: 800 },
    },
    ctx = await browser.newContext(options),
    owner = await ctx.newPage();
  const headers = { origin: process.env.E2E_BASE_URL! };
  try {
    await createLab(admin, owner);
    await sidebar(
      owner,
      ["/billing", "/tests", "/reports/review", "/settings/lab"],
      [],
    );
    for (const role of [
      "reception",
      "technician",
      "pathologist",
      "admin",
      "reseller",
    ]) {
      const email = role + randomUUID() + "@labsarthi.test",
        platform = ["admin", "reseller"].includes(role);
      let resellerId;
      if (role === "reseller") {
        const r = await admin.request.post("/api/admin", {
          headers,
          data: {
            action: "create-reseller",
            name: "Parity reseller",
            email: "office" + email,
          },
        });
        expect(r.ok()).toBe(true);
        resellerId = (await r.json()).id;
      }
      const r = platform
        ? await admin.request.post("/api/admin", {
            headers,
            data: {
              action: "create-user",
              name: role,
              email,
              platformRole: role,
              resellerId,
            },
          })
        : await owner.request.post("/api/settings", {
            headers,
            data: {
              action: "invite-staff",
              input: { name: role, email, labRole: role },
            },
          });
      expect(r.ok()).toBe(true);
      const staff = await browser.newContext(options);
      try {
        const page = await staff.newPage();
        await page.goto(await invitationFor(email));
        await page
          .getByLabel("Full name", { exact: true })
          .fill("Parity " + role);
        await page
          .getByLabel("Mobile number", { exact: true })
          .fill("9876543210");
        await page.getByLabel("Password", { exact: true }).fill(OWNER_PASSWORD);
        await page
          .getByRole("button", { name: "Activate account", exact: true })
          .click();
        await expect(page).not.toHaveURL(/\/invite\//);
        if (platform) {
          await sidebar(
            page,
            [
              "/admin/labs",
              role === "reseller"
                ? "/admin/reseller-pricing"
                : "/admin/resellers",
            ],
            ["/admin/users", "/admin/settings"],
          );
          if (role === "admin") {
            const name = "Reactivate " + randomUUID().slice(0, 8);
            const created = await admin.request.post("/api/admin", {
              headers, data: { action: "create-lab", name, ownerEmail: "paused" + email },
            });
            expect(created.ok()).toBe(true);
            const { id } = await created.json();
            const paused = await admin.request.post("/api/admin", {
              headers, data: { action: "update-lab", id, status: "suspended" },
            });
            expect(paused.ok()).toBe(true);
            await page.goto("/admin/labs");
            const row = page.getByRole("row").filter({ hasText: name });
            await row.getByRole("button", { name: "Actions", exact: true }).click();
            await page.getByRole("textbox", { name: "Search actions" }).fill("Reactivate");
            await page.getByRole("button", { name: "Reactivate lab", exact: true }).click();
            await expect(row.getByText("Active", { exact: true })).toBeVisible();
          }
          continue;
        }
        const allowed =
          role === "reception"
            ? ["/patients/register", "/billing"]
            : role === "technician"
              ? ["/samples", "/reports/entry"]
              : ["/reports/review", "/tests"];
        const denied =
          role === "reception"
            ? ["/reports/review", "/reports/entry"]
            : role === "technician"
              ? [
                  "/billing",
                  "/patients/register",
                  "/settings/lab",
                  "/settings/wallet",
                  "/tests",
                  "/doctors",
                ]
              : ["/samples", "/billing", "/settings/lab"];
        await sidebar(page, allowed, denied);
        for (const href of denied) {
          const response = await page.goto(href);
          expect(response?.status(), role + " " + href).toBe(403);
          await expect(
            page.getByRole("link", { name: "Return to dashboard" }),
          ).toBeVisible();
        }
        if (role === "reception") {
          const saved = await owner.request.post("/api/settings", {
            headers, data: { action: "role", input: { role, permission: "samples.collect", enabled: false } },
          });
          expect(saved.ok()).toBe(true);
          expect((await page.goto("/samples"))?.status()).toBe(403);
          await page.goto("/dashboard");
          await sidebar(page, ["/billing"], ["/samples"]);
        }
        if (role === "technician") {
          expect(
            (
              await page.request.post("/api/records", {
                headers,
                data: { kind: "doctor", action: "create", name: "Blocked" },
              })
            ).status(),
          ).toBe(403);
          for (const enabled of [true, false]) {
            const saved = await owner.request.post("/api/settings", {
              headers,
              data: {
                action: "role",
                input: { role, permission: "doctors.manage", enabled },
              },
            });
            expect(saved.ok()).toBe(true);
            expect((await page.goto("/doctors"))?.status()).toBe(
              enabled ? 200 : 403,
            );
            await page.goto("/dashboard");
            await sidebar(
              page,
              enabled ? ["/doctors"] : [],
              enabled ? [] : ["/doctors"],
            );
          }
        }
      } finally {
        await staff.close();
      }
    }
  } finally {
    await ctx.close();
  }
});
test("preview and import 1,000 rows, repeat safely and search paged patients at 360px", async ({
  page: admin,
  browser,
}) => {
  await signInAdmin(admin);
  const ctx = await browser.newContext({
    baseURL: process.env.E2E_BASE_URL,
    viewport: { width: 360, height: 800 },
  });
  try {
    const page = await ctx.newPage();
    await createLab(admin, page);
    await page.goto("/settings/import");
    const csv =
      "Legacy name,Mobile,Gender,Age in years\n" +
      Array.from({ length: 1000 }, (_, i) =>
        [
          "Import Patient " + String(i).padStart(4, "0"),
          String(9800000000 + i),
          "F",
          35,
        ].join(","),
      ).join("\n") +
      "\nBad phone,123,F,21";
    await page.getByLabel("Excel or CSV file").setInputFiles({
      name: "legacy.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(csv),
    });
    await page.getByRole("button", { name: "Read columns" }).click();
    await page.getByRole("button", { name: "Name", exact: true }).click();
    await page
      .getByRole("textbox", { name: "Search Name", exact: true })
      .fill("Legacy name");
    await page.getByRole("option", { name: /Legacy name/ }).click();
    await page.getByRole("button", { name: "Preview rows" }).click();
    await expect(page.getByText("1000 valid · 1 skipped")).toBeVisible();
    await page.getByRole("button", { name: "Import valid rows" }).click();
    await expect(page.getByText("1000 imported, 1 skipped.")).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.getByRole("button", { name: "Preview rows" }).click();
    await expect(page.getByText("0 valid · 1001 skipped")).toBeVisible();
    const downloaded = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download errors" }).click();
    expect((await downloaded).suggestedFilename()).toBe("patients-errors.csv");
    await page.goto("/patients");
    await expect(page.locator("tbody tr")).toHaveCount(25);
    const first = await page.locator("tbody tr strong").first().innerText();
    await page.getByRole("button", { name: "Next page" }).click();
    await expect(page.getByText("Page 2", { exact: true })).toBeVisible();
    await expect(page.locator("tbody")).not.toContainText(first);
    await page
      .getByRole("textbox", { name: "Search records" })
      .fill("Import Patient 0999");
    await expect(page.locator("tbody tr")).toHaveCount(1);
    await expect(page.locator("tbody")).toContainText("Import Patient 0999");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  } finally {
    await ctx.close();
  }
});
test("marketing discovery files are public", async ({ request }) => {
  for (const path of ["/robots.txt", "/sitemap.xml", "/favicon.ico"]) {
    const r = await request.get(path, {
      headers: { host: "labsarthi.test" },
      maxRedirects: 0,
    });
    expect(r.status()).toBe(200);
    expect(r.headers()["content-type"]).toMatch(/text\/plain|xml|image\//);
  }
});
