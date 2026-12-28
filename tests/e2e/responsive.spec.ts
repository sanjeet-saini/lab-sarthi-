import { test, expect, type BrowserContext, type Page } from "@playwright/test";
import {
  assertLayout,
  collectAllSamples,
  createLab,
  registerPatient,
  signInAdmin,
} from "./helpers";

test.describe("phone, tablet and desktop layouts", () => {
  let adminContext: BrowserContext;
  let ownerContext: BrowserContext;
  let admin: Page;
  let owner: Page;
  let caseId: string;
  test.beforeAll(async ({ browser }) => {
    const contextOptions = {
      baseURL: process.env.E2E_BASE_URL,
      acceptDownloads: true,
    };
    adminContext = await browser.newContext(contextOptions);
    ownerContext = await browser.newContext(contextOptions);
    admin = await adminContext.newPage();
    owner = await ownerContext.newPage();
    await signInAdmin(admin);
    await createLab(admin, owner, {
      name: "Responsive Laboratory With A Long Name For Small Screens And Large Desktops",
      credit: "12345678901.50",
    });
    const bill = await registerPatient(owner);
    caseId = bill.caseId;
    await collectAllSamples(owner, caseId, 1);
  });
  test.afterAll(async () => {
    await ownerContext?.close();
    await adminContext?.close();
  });
  for (const width of [320, 360, 768, 1366, 1920, 2560]) {
    for (const colour of ["light", "dark"] as const) {
      test(`${width}px ${colour}: login, registration, entry, workflow and admin labs`, async () => {
        await owner.emulateMedia({ colorScheme: colour });
        await admin.emulateMedia({ colorScheme: colour });
        await owner.setViewportSize({ width, height: 1000 });
        await admin.setViewportSize({ width, height: 1000 });
        await owner.addInitScript((theme) => {
          localStorage.setItem("theme", theme);
          document.documentElement.dataset.theme = theme;
        }, colour);
        await admin.addInitScript((theme) => {
          localStorage.setItem("theme", theme);
          document.documentElement.dataset.theme = theme;
        }, colour);
        const extendedRoutes =
          (width === 320 && colour === "dark") ||
          (width === 1366 && colour === "light");
        for (const route of [
          "/login",
          "/patients/register",
          `/reports/entry/${caseId}`,
          "/workflow",
        ]) {
          await owner.goto(route);
          await assertLayout(owner);
          if (route === "/patients/register") {
            await owner
              .getByRole("button", { name: "Type", exact: true })
              .click();
            await expect(
              owner.getByRole("textbox", { name: "Search Type", exact: true }),
            ).toBeVisible();
            await assertLayout(owner);
            await owner.keyboard.press("Escape");
          }
        }
        await admin.goto("/admin/labs");
        await assertLayout(admin);
        if (extendedRoutes) {
          for (const route of [
            "/tests",
            "/patients",
            "/doctors",
            "/billing",
            "/reports",
            "/settings/wallet",
            "/settings/print",
            "/settings/staff",
            "/marketing",
          ]) {
            await owner.goto(route);
            await assertLayout(owner);
          }
        }
      });
    }
  }
  for (const zoom of [1.25, 1.5]) {
    test(`desktop controls remain usable at ${zoom * 100}% zoom`, async () => {
      await owner.setViewportSize({ width: 1366, height: 1000 });
      for (const route of [
        "/patients/register",
        `/reports/entry/${caseId}`,
        "/workflow",
      ]) {
        await owner.goto(route);
        await owner.evaluate((value) => {
          document.documentElement.style.zoom = String(value);
        }, zoom);
        await assertLayout(owner);
      }
    });
  }
});
