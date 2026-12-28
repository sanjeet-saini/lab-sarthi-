import {
  test,
  expect,
  chromium,
  webkit,
  firefox,
  type Page,
} from "@playwright/test";
import { layoutIssues } from "./mobile-checks";
import { randomUUID } from "node:crypto";
import {
  signInAdmin,
  invitationFor,
  OWNER_PASSWORD,
  assertLayout,
} from "./helpers";
const api = (page: Page, action: string, data: Record<string, unknown> = {}) =>
  page.request.post("/api/admin", {
    headers: { origin: process.env.E2E_BASE_URL! },
    data: { action, ...data },
  });
async function activate(page: Page, email: string) {
  await page.goto(await invitationFor(email));
  await page.getByLabel("Full name", { exact: true }).fill("Partner staff");
  await page.getByLabel("Mobile number", { exact: true }).fill("9876543210");
  await page.getByLabel("Password", { exact: true }).fill(OWNER_PASSWORD);
  await page
    .getByRole("button", { name: "Activate account", exact: true })
    .click();
  await expect(page).not.toHaveURL(/\/invite\//);
}
test("360px credit, receipts, admin permission and return from customer workspace", async ({
  page,
  browser,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await signInAdmin(page);
  const suffix = randomUUID(),
    name = "Credit lab " + suffix.slice(0, 8);
  const labResult = await api(page, "create-lab", {
    name,
    ownerEmail: suffix + "@labsarthi.test",
    trialCredit: "0",
  });
  expect(labResult.ok()).toBe(true);
  const lab = await labResult.json();
  await page.goto("/admin/labs");
  await page
    .getByRole("textbox", { name: "Search records" })
    .fill(lab.customerCode);
  const row = page.getByRole("row").filter({ hasText: name });
  await expect(row).toContainText("Standard · Starter");
  await row.getByRole("button", { name: "Actions" }).click();
  await page.getByRole("button", { name: "Add credit", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Amount (₹)").fill("10.50");
  await expect(dialog).toContainText("GST 18%: ₹1.89");
  await dialog.getByLabel("Reference number").fill("UPI-123");
  await assertLayout(page);
  const saved = page.waitForResponse((r) => r.url().endsWith("/api/admin"));
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  expect((await saved).ok()).toBe(true);
  await expect(dialog).toBeHidden();
  await row.getByRole("button", { name: "Actions" }).click();
  await page.getByRole("button", { name: "Login as lab owner" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Save", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Return to admin" }),
  ).toBeVisible();
  await expect(page.locator(".app-shell")).toBeVisible();
  await page.goto("/settings/wallet");
  await expect(
    page.getByText("Customer ID: " + lab.customerCode, { exact: true }),
  ).toBeVisible();
  const headers = { origin: process.env.E2E_BASE_URL! };
  expect(
    (
      await page.request.post("/api/profile", {
        headers,
        data: { name: "Replacement", phone: "9876543210" },
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await page.request.post("/api/wallet", {
        headers,
        data: {
          action: "request-top-up",
          amount: "1",
          reason: "Assisted request",
        },
      })
    ).ok(),
  ).toBe(true);
  const activity = (
    await (await page.request.get("/api/settings?section=activity")).json()
  ).activity;
  expect(
    activity.some(
      (r: { action: string; impersonatedBy?: string }) =>
        r.action === "wallet.topup_requested" && r.impersonatedBy,
    ),
  ).toBe(true);
  const exported = await page.request.get(
    (await page
      .getByRole("link", { name: "Download ledger CSV" })
      .getAttribute("href"))!,
  );
  expect(await exported.text()).toContain(lab.customerCode);
  await page
    .getByRole("row")
    .filter({ hasText: "UPI-123" })
    .getByRole("button", { name: "Actions", exact: true })
    .click();
  const receipt = page.getByRole("link", { name: "Print receipt" }).first();
  const printed = await page.request.get((await receipt.getAttribute("href"))!);
  expect(await printed.text()).toContain("UPI-123");
  const state = await page.context().storageState();
  for (const engine of [chromium, webkit, firefox]) {
    const executablePath =
      engine === firefox
        ? process.env.FIREFOX_EXECUTABLE_PATH
        : engine === chromium
          ? process.env.CHROMIUM_EXECUTABLE_PATH
          : undefined;
    const instance = await engine.launch({
      headless: true,
      ...(executablePath ? { executablePath } : {}),
    });
    try {
      const context = await instance.newContext({
        baseURL: process.env.E2E_BASE_URL,
        storageState: state,
      });
      const walletPage = await context.newPage();
      await walletPage.goto("/settings/wallet");
      const banner = walletPage.locator(".acting-banner");
      await expect(banner).toBeVisible();
      await walletPage.evaluate(() =>
        window.scrollTo(0, document.documentElement.scrollHeight),
      );
      await expect
        .poll(() =>
          banner.evaluate((el) => Math.round(el.getBoundingClientRect().top)),
        )
        .toBe(0);
      await walletPage.evaluate(() => window.scrollTo(0, 0));
      for (const width of [320, 360, 375, 393, 412, 768, 1024, 1440, 2560]) {
        await walletPage.setViewportSize({ width, height: 800 });
        for (const theme of ["light", "dark"] as const) {
          await walletPage.emulateMedia({ colorScheme: theme });
          for (const zoom of [1, 1.25, 1.5]) {
            await walletPage.evaluate(
              ({ theme, zoom }) => {
                document.documentElement.dataset.theme = theme;
                document.documentElement.style.zoom = String(zoom);
              },
              { theme, zoom },
            );
            await walletPage.evaluate(
              () =>
                new Promise<void>((resolve) =>
                  requestAnimationFrame(() =>
                    requestAnimationFrame(() => resolve()),
                  ),
                ),
            );
            expect(
              await layoutIssues(walletPage),
              engine.name() +
                " wallet at " +
                width +
                "px " +
                theme +
                " " +
                zoom,
            ).toEqual([]);
          }
        }
      }
    } finally {
      await instance.close();
    }
  }
  await page.getByRole("button", { name: "Return to admin" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  const other = await browser.newContext({
    baseURL: process.env.E2E_BASE_URL,
    viewport: { width: 360, height: 800 },
  });
  try {
    const partner = await other.newPage(),
      email = "reseller-" + suffix + "@labsarthi.test";
    const seller = await (
      await api(page, "create-reseller", { name: "Credit partner", email })
    ).json();
    await activate(partner, email);
    expect(
      (
        await api(partner, "top-up", {
          ownerType: "lab",
          ownerId: lab.id,
          amount: "1",
        })
      ).status(),
    ).toBe(403);
    expect(
      (
        await api(page, "update-lab", { id: lab.id, resellerId: seller.id })
      ).ok(),
    ).toBe(true);
    await partner.goto("/admin/labs");
    await partner
      .getByRole("row")
      .filter({ hasText: name })
      .getByRole("button", { name: "Actions" })
      .click();
    await partner
      .getByRole("button", { name: "Add credit", exact: true })
      .click();
    await partner.getByRole("dialog").getByLabel("Amount (₹)").fill("10");
    await partner
      .getByRole("dialog")
      .getByRole("button", { name: "Save" })
      .click();
    await expect(partner.getByRole("dialog")).toContainText(
      "insufficient credit",
      { ignoreCase: true },
    );
    const email2 = "admin-" + suffix + "@labsarthi.test";
    expect(
      (
        await api(page, "create-user", {
          name: "Credit admin",
          email: email2,
          platformRole: "admin",
        })
      ).ok(),
    ).toBe(true);
    await activate(partner, email2);
    expect(
      (
        await api(partner, "top-up", {
          ownerType: "reseller",
          ownerId: seller.id,
          amount: "2",
          mode: "Free credit",
        })
      ).ok(),
    ).toBe(true);
    expect(
      (
        await api(partner, "adjust", {
          ownerType: "lab",
          ownerId: lab.id,
          direction: "credit",
          amount: "2",
          reason: "Correction",
        })
      ).status(),
    ).toBe(403);
  } finally {
    await other.close();
  }
});

test("create and edit a custom plan, manage a lab user and enter the assigned reseller workspace", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await signInAdmin(page);
  const id = randomUUID(),
    email = "plan-" + id + "@labsarthi.test",
    name = "Plan lab " + id.slice(0, 8);
  const partnerName = "Partner " + id.slice(0, 8);
  await page.goto("/admin/labs");
  await page.getByRole("button", { name: "Create lab", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Lab name", { exact: true }).fill(name);
  await dialog.getByLabel("Owner email", { exact: true }).fill(email);
  const plan = dialog.getByRole("button", {
    name: "Pricing plan",
    exact: true,
  });
  await expect(plan).toContainText("Starter ₹1");
  await plan.click();
  await page.getByRole("option", { name: "Custom rates", exact: true }).click();
  await dialog.getByRole("button", { name: "Remove slab" }).last().click();
  await dialog.getByRole("button", { name: "Remove slab" }).last().click();
  await dialog.getByLabel("Slab name").fill("Clinic contract");
  await dialog.getByLabel("To report (blank for onwards)").fill("");
  await dialog.getByLabel("Rate per report (₹)").fill("1.65");
  const save = async () => {
    const response = page.waitForResponse(
      (r) => r.url().endsWith("/api/admin") && r.request().method() === "POST",
    );
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    const result = await response;
    expect(result.ok()).toBe(true);
  };
  await save();
  const row = page.getByRole("row").filter({ hasText: name });
  const labCode = await row.getByText(/^LS-C\d+$/).innerText();
  await expect(row).toContainText("Custom");
  const action = async (label: string) => {
    await row.getByRole("button", { name: "Actions", exact: true }).click();
    await page.getByRole("button", { name: label, exact: true }).click();
  };
  await action("Edit lab");
  await expect(dialog.getByLabel("Customer ID", { exact: true })).toHaveValue(
    labCode,
  );
  await expect(dialog.getByLabel("Rate per report (₹)")).toHaveValue("1.65");
  await dialog.getByRole("button", { name: "Reseller", exact: true }).click();
  await page.getByRole("button", { name: /Add new reseller/ }).click();
  await dialog.getByLabel("Name", { exact: true }).fill(partnerName);
  await dialog
    .getByLabel("Email", { exact: true })
    .fill("partner-" + id + "@labsarthi.test");
  await save();
  await expect(
    dialog.getByRole("button", { name: "Reseller", exact: true }),
  ).toContainText(partnerName);
  page.once("dialog", (prompt) => prompt.accept());
  await save();
  await expect(dialog).toBeHidden();
  await action("Users");
  await dialog.getByRole("button", { name: "Actions", exact: true }).click();
  await page
    .getByRole("button", { name: "Set new password", exact: true })
    .click();
  await dialog.locator('input[type="password"]').first().fill(OWNER_PASSWORD);
  await dialog.getByLabel("Repeat password").fill(OWNER_PASSWORD);
  await expect(
    dialog.getByRole("button", { name: "Ask user to change at next login" }),
  ).toContainText("Yes");
  await save();
  await expect(dialog).toBeHidden();
  await page.goto("/admin/resellers");
  const seller = page.getByRole("row").filter({ hasText: partnerName });
  const resellerCode = await seller.getByText(/^LS-R\d+$/).innerText();
  await seller.getByRole("button", { name: "Actions", exact: true }).click();
  await page.getByRole("button", { name: "View labs", exact: true }).click();
  await expect(
    page.getByRole("link", { name: "Clear reseller filter" }),
  ).toContainText(partnerName);
  await expect(row).toBeVisible();
  const filteredUrl = page.url(),
    partnerId = new URL(filteredUrl).searchParams.get("reseller")!;
  expect(
    (
      await api(page, "top-up", {
        ownerType: "reseller",
        ownerId: partnerId,
        amount: "5.00",
        mode: "Free credit",
        reason: "Browser test",
      })
    ).ok(),
  ).toBe(true);
  await row.getByRole("button", { name: "Actions" }).click();
  await expect(
    page.getByRole("button", {
      name: new RegExp("Under reseller " + partnerName),
    }),
  ).toBeDisabled();
  await page
    .getByRole("button", { name: "Login as reseller", exact: true })
    .click();
  await expect(page.locator(".acting-banner")).toContainText(resellerCode);
  await page.goto("/admin/labs");
  await action("Add credit");
  await dialog.getByLabel("Amount (₹)").fill("1.00");
  await save();
  await page.getByRole("button", { name: "Return to admin" }).click();
  await expect(page.locator(".acting-banner")).toBeHidden();
  await page.goto(filteredUrl);
  await page
    .getByRole("button", { name: "Create lab for this reseller" })
    .click();
  await expect(
    dialog.getByRole("button", { name: "Reseller", exact: true }),
  ).toContainText(partnerName);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await Promise.all([
    page.waitForEvent("domcontentloaded"),
    action("Resend owner invitation"),
  ]);
  await page.getByRole("button", { name: "Reseller", exact: true }).click();
  await page
    .getByRole("option", { name: "Direct customers", exact: true })
    .click();
  await expect(page).toHaveURL(/reseller=direct$/);
  await expect(row).toHaveCount(0);
  await page.goto("/admin/users");
  await page.getByRole("textbox", { name: "Search records" }).fill(email);
  await expect(page.getByRole("row").filter({ hasText: email })).toHaveCount(0);
  await expect(page.getByText(/^0 records ·/)).toBeVisible();
  await page.goto("/admin/resellers");
  await seller.getByRole("button", { name: "Actions", exact: true }).click();
  await page
    .getByRole("button", { name: "Login as reseller", exact: true })
    .click();
  await save();
  await expect(page.locator(".acting-banner")).toContainText(resellerCode);
  await page.goto("/admin/labs");
  await expect(
    page.getByRole("row").filter({ hasText: labCode }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Return to admin" }).click();
  await expect(page.locator(".acting-banner")).toBeHidden();
});

test("360px custom wallet viewer has only assigned navigation and API access", async ({
  page,
  browser,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await signInAdmin(page);
  const suffix = randomUUID(),
    roleName = "Wallet viewer " + suffix.slice(0, 8);
  await page.goto("/admin/roles");
  await page.getByRole("button", { name: "Create role", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name", { exact: true }).fill(roleName);
  await dialog.getByLabel("wallets.view", { exact: true }).check();
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(roleName, { exact: true })).toBeVisible();
  await page.goto("/admin/users");
  await page.getByRole("button", { name: "Invite user" }).click();
  await dialog.getByLabel("Name", { exact: true }).fill("Wallet viewer");
  const email = "viewer-" + suffix + "@labsarthi.test";
  await dialog.getByLabel("Email", { exact: true }).fill(email);
  await dialog.getByRole("button", { name: "Role", exact: true }).click();
  await page.getByRole("option", { name: roleName }).click();
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(email, { exact: true })).toBeVisible();
  const other = await browser.newContext({
    baseURL: process.env.E2E_BASE_URL,
    viewport: { width: 360, height: 800 },
  });
  try {
    const viewer = await other.newPage();
    await activate(viewer, email);
    await viewer.goto("/admin/wallets");
    await expect(
      viewer.getByRole("heading", { name: "Immutable ledger" }),
    ).toBeVisible();
    await expect(viewer.locator('nav a[href="/admin/roles"]')).toHaveCount(0);
    expect(
      (
        await api(viewer, "adjust", {
          ownerType: "lab",
          ownerId: randomUUID(),
          direction: "credit",
          amount: "1",
          reason: "Correction",
        })
      ).status(),
    ).toBe(403);
    await viewer.goto("/admin/users");
    await expect(
      viewer.getByRole("heading", { name: /permission denied/i }),
    ).toBeVisible();
  } finally {
    await other.close();
  }
});
