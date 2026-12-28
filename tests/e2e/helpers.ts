import { expect, type BrowserContext, type Page } from "@playwright/test";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

export const OWNER_PASSWORD = "E2E-only owner password 42!";
export async function signIn(page: Page, email: string, password: string) {
  await page.goto("/login/password");
  await page.getByLabel("EMAIL OR MOBILE NUMBER", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}
export async function signInAdmin(page: Page) {
  await signIn(
    page,
    process.env.E2E_ADMIN_EMAIL!,
    process.env.E2E_ADMIN_PASSWORD!,
  );
}

export async function invitationFor(email: string) {
  let invitation = "";
  await expect
    .poll(
      async () => {
        const folder = process.env.E2E_MAIL_DIR!;
        for (const file of await readdir(folder)) {
          try {
            const message = JSON.parse(
              await readFile(join(folder, file), "utf8"),
            ) as { to: string; text: string };
            if (message.to === email) {
              const match = message.text.match(
                /https?:\/\/[^\s]+\/invite\/[A-Za-z0-9_-]{43}/,
              );
              if (match) invitation = match[0];
            }
          } catch {
            /* A delivery file may still be finishing its atomic write. */
          }
        }
        return !!invitation;
      },
      {
        timeout: 20_000,
        message: "Expected the lab invitation to reach the local email sink",
      },
    )
    .toBe(true);
  return invitation;
}

export async function createLab(
  adminPage: Page,
  ownerPage: Page,
  options: { name?: string; credit?: string } = {},
) {
  const email = `owner-${randomUUID()}@labsarthi.test`;
  await adminPage.goto("/admin/labs");
  await adminPage
    .getByRole("button", { name: "Create lab", exact: true })
    .click();
  const dialog = adminPage.getByRole("dialog");
  await dialog
    .getByLabel("Lab name", { exact: true })
    .fill(options.name ?? "E2E Care Laboratory");
  await dialog.getByLabel("Owner email", { exact: true }).fill(email);
  await dialog
    .getByLabel("Trial credit (₹)", { exact: true })
    .fill(options.credit ?? "100");
  const saved = adminPage.waitForResponse(
    (response) =>
      response.url().endsWith("/api/admin") &&
      response.request().method() === "POST",
  );
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  expect((await saved).ok()).toBe(true);
  await ownerPage.goto(await invitationFor(email));
  await ownerPage
    .getByLabel("Full name", { exact: true })
    .fill("E2E Lab Owner");
  await ownerPage
    .getByLabel("Mobile number", { exact: true })
    .fill("9876543210");
  await ownerPage.getByLabel("Password", { exact: true }).fill(OWNER_PASSWORD);
  await ownerPage
    .getByRole("button", { name: "Activate account", exact: true })
    .click();
  await expect(ownerPage).not.toHaveURL(/\/invite\//);
  return { email, password: OWNER_PASSWORD };
}

export async function chooseTest(page: Page, code: string) {
  const search = page.getByRole("textbox", {
    name: "Search Test",
    exact: true,
  });
  if (!(await search.isVisible()))
    await page.getByRole("button", { name: "Test", exact: true }).click();
  await search.fill(code);
  await page.getByRole("option").filter({ hasText: code }).first().click();
  await page.keyboard.press("Escape");
}

export async function registerPatient(
  page: Page,
  codes = ["CBC"],
  name = "Responsive Patient With A Long Name For Layout Checks",
  referral?: {name:string;phone:string},
) {
  await page.goto("/patients/register");
  if(referral){
    const saved=await page.request.post("/api/records",{headers:{origin:new URL(page.url()).origin},data:{action:"create",kind:"doctor",...referral}});
    expect(saved.ok()).toBe(true);
    await page.getByRole("button",{name:"Referring doctor",exact:true}).click();
    await page.getByRole("textbox",{name:"Search Referring doctor",exact:true}).fill(referral.name);
    await page.getByRole("option",{name:new RegExp(referral.name)}).click();
  }
  await page.getByLabel("Mobile number", { exact: true }).fill("9876543210");
  await page.getByLabel("Full name", { exact: true }).fill(name);
  await page.getByLabel("Age years", { exact: true }).fill("32");
  for (const code of codes) await chooseTest(page, code);
  if (codes.length > 1) {
    await page
      .locator(".selected-tests > div")
      .first()
      .getByRole("button", { name: "Actions", exact: true })
      .click();
    await page
      .getByRole("textbox", { name: "Search actions", exact: true })
      .fill("remove");
    await page
      .locator(".action-popover")
      .getByRole("button", { name: "Remove test", exact: true })
      .click();
    await expect(page.locator(".selected-tests > div")).toHaveCount(
      codes.length - 1,
    );
    await chooseTest(page, codes[0]);
  }
  await page
    .getByRole("button", { name: "Mark fully paid", exact: true })
    .click();
  const registered = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/billing") &&
      response.request().method() === "POST",
  );
  await page
    .getByRole("button", { name: "Save & Generate Bill", exact: true })
    .click();
  const response = await registered;
  expect(response.ok()).toBe(true);
  const bill = (await response.json()) as {
    invoiceId: string;
    caseId: string;
    invoiceNumber: string;
  };
  await expect(
    page.getByText("Patient registered. The bill is ready.", { exact: true }),
  ).toBeVisible();
  return bill;
}

export async function collectAllSamples(
  page: Page,
  caseId: string,
  count: number,
) {
  for (let sample = 0; sample < count; sample++) {
    await page.goto("/samples");
    const row = page.locator(`tr[data-case-id="${caseId}"]`).first();
    await row.getByRole("button", { name: "Actions", exact: true }).click();
    const collected = page.waitForResponse(
      (response) =>
        response.url().endsWith("/api/results") &&
        response.request().method() === "POST",
    );
    await page
      .locator(".action-popover")
      .getByRole("button", { name: "Collect sample", exact: true })
      .click();
    expect((await collected).ok()).toBe(true);
    await expect(page.locator(`tr[data-case-id="${caseId}"]`)).toHaveCount(
      count - sample - 1,
    );
  }
}

export async function setPrice(page: Page, code: string, value: string) {
  await page.goto("/tests");
  await page.getByLabel("Search tests", { exact: true }).fill(code);
  const row = page.getByRole("row").filter({ hasText: code }).last();
  await row.getByRole("button", { name: "Actions", exact: true }).click();
  await page
    .locator(".action-popover")
    .getByRole("button", { name: "Edit price", exact: true })
    .click();
  await page.getByLabel(`Price for ${code}`, { exact: true }).fill(value);
  const saved = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/catalog") &&
      response.request().method() === "POST",
  );
  await row.getByRole("button", { name: "Save", exact: true }).click();
  expect((await saved).ok()).toBe(true);
  await expect(
    page.getByLabel(`Price for ${code}`, { exact: true }),
  ).toHaveCount(0);
}

export async function assertLayout(page: Page) {
  await expect
    .poll(
      () =>
        page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth + 1,
        ),
      { message: "Page must not scroll horizontally" },
    )
    .toBe(true);
  const undersized = await page.locator("button").evaluateAll((buttons) =>
    buttons.flatMap((button) => {
      const rect = button.getBoundingClientRect();
      const style = getComputedStyle(button);
      if (
        style.visibility === "hidden" ||
        style.display === "none" ||
        rect.width === 0 ||
        rect.height === 0 ||
        rect.right <= 0 ||
        rect.left >= innerWidth
      )
        return [];
      return rect.height < 43.5
        ? [
            `${button.textContent?.trim() || button.getAttribute("aria-label")}: ${rect.height}`,
          ]
        : [];
    }),
  );
  expect(
    undersized,
    "Visible button targets must be at least 44px tall",
  ).toEqual([]);
}
