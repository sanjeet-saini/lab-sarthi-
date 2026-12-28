import { test, expect } from "@playwright/test";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { signInAdmin } from "./helpers";

test("verified self signup starts a trial, Admin filters the lead and can extend and convert the lab", async ({
  page,
  browser,
}) => {
  const suffix = Date.now().toString(),
    email = `trial-ui-${suffix}@example.in`,
    labName = `Trial UI ${suffix}`;
  await page.goto("/signup");
  for (const width of [320, 768, 1366, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      ),
    ).toBe(true);
    await page.evaluate(() => {
      document.body.style.zoom = "1.5";
    });
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      ),
      `Signup overflow at ${width}px / 150%`,
    ).toBe(true);
    await page.evaluate(() => {
      document.body.style.zoom = "1";
    });
  }
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.getByLabel("Owner name", { exact: true }).fill("Trial UI owner");
  await page.getByLabel("Lab name", { exact: true }).fill(labName);
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page
    .getByLabel("Indian mobile", { exact: true })
    .fill("98" + suffix.slice(-8));
  await page.getByLabel("City", { exact: true }).fill("New Delhi");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Send verification code" }).click();
  await expect(
    page.getByLabel("Verification code", { exact: true }),
  ).toBeVisible();
  let code = "";
  await expect
    .poll(async () => {
      for (const file of await readdir(process.env.E2E_MAIL_DIR!)) {
        const mail = JSON.parse(
          await readFile(join(process.env.E2E_MAIL_DIR!, file), "utf8"),
        );
        if (mail.to === email)
          code = mail.text.match(/code is (\d{6})/)?.[1] ?? "";
      }
      return code.length;
    })
    .toBe(6);
  await page.getByLabel("Verification code", { exact: true }).fill(code);
  await page.getByRole("button", { name: "Verify and start trial" }).click();
  await expect(page.locator(".trial-banner")).toContainText(
    "Free trial: 7 days left",
  );
  await page.goto("/settings/wallet");
  await expect(
    page.getByText("Current plan: Starter", { exact: true }),
  ).toBeVisible();
  const adminContext = await browser.newContext({
    baseURL: process.env.E2E_BASE_URL,
  });
  try {
    const admin = await adminContext.newPage();
    await signInAdmin(admin);
    await admin.goto("/admin/leads");
    await admin.getByRole("button", { name: /Lead type/ }).click();
    await admin
      .getByRole("textbox", { name: /Search.*Lead type/i })
      .fill("trial");
    await admin.getByRole("option", { name: "Trial signup" }).click();
    await admin.getByLabel("Search leads", { exact: true }).fill(email);
    await expect(admin.locator(".inbox-row")).toHaveCount(1);
    await expect(admin.locator(".inbox-row")).toContainText(labName);
    await admin.goto("/admin/labs");
    await admin.getByRole("textbox", { name: "Search records" }).fill(labName);
    const row = admin.getByRole("row").filter({ hasText: labName });
    await expect(row).toContainText("7 days left");
    await row.getByRole("button", { name: "Actions", exact: true }).click();
    await admin
      .getByRole("button", { name: "Extend trial", exact: true })
      .click();
    await admin
      .getByRole("dialog")
      .getByLabel("Additional days", { exact: true })
      .fill("3");
    await admin
      .getByRole("dialog")
      .getByRole("button", { name: "Save", exact: true })
      .click();
    await expect(
      admin.getByRole("row").filter({ hasText: labName }),
    ).toContainText("10 days left");
    await admin.goto("/admin/wallets");
    const wallet = admin.getByRole("row").filter({ hasText: labName });
    await wallet.getByRole("button", { name: "Actions", exact: true }).click();
    await admin.getByRole("button", { name: "Add credit", exact: true }).click();
    const dialog = admin.getByRole("dialog");
    await dialog.getByLabel("Amount (₹)", { exact: true }).fill("100");
    await dialog
      .getByLabel("Note", { exact: true })
      .fill("Trial conversion QA");
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(dialog).not.toBeVisible();
    await page.reload();
    await expect(page.locator(".trial-banner")).toHaveCount(0);
  } finally {
    await adminContext.close();
  }
});
