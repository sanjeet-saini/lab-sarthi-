import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { signInAdmin } from "./helpers";

const SHOTS = process.env.LOGIN_SHOTS_DIR ?? ".cache/login-methods";
const EMAIL = process.env.E2E_ADMIN_EMAIL!;
const field = (page: Page) =>
  page.getByLabel("EMAIL OR MOBILE NUMBER", { exact: true });

async function mailedCodes() {
  const directory = process.env.E2E_MAIL_DIR!;
  const files = await Promise.all(
    (await readdir(directory)).map(async (name) => ({
      path: join(directory, name),
      time: (await stat(join(directory, name))).mtimeMs,
    })),
  );
  const codes: string[] = [];
  for (const { path } of files.sort((a, b) => a.time - b.time)) {
    const message = JSON.parse(await readFile(path, "utf8")) as {
      to: string;
      text: string;
    };
    const code = message.text.match(/\b\d{6}\b/)?.[0];
    if (message.to === EMAIL && code) codes.push(code);
  }
  return codes;
}
async function save(page: Page, body: Record<string, unknown>) {
  const result = await page.evaluate(async (data) => {
    const response = await fetch("/api/admin", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(data),
    });
    return { ok: response.ok, body: await response.text() };
  }, body);
  expect(result.ok, result.body).toBe(true);
}
/** Every width of the approved pattern; phones also held sideways. */
const SIZES = [
  [320, 640], [360, 740], [390, 844], [412, 915], [430, 932], [568, 320],
  [744, 1133], [820, 1180], [844, 390], [911, 512], [1024, 768], [1093, 614],
  [1180, 820], [1200, 800], [1280, 720], [1366, 768], [1440, 900], [1536, 864],
  [1920, 1080], [2560, 1440],
];
/** Sideways scroll, controls outside the page or over each other, small targets. */
const problems = (page: Page, scope: string) =>
  page.evaluate((selector) => {
    const found: string[] = [];
    const width = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > width + 1)
      found.push(`page is ${document.documentElement.scrollWidth} px wide`);
    const items = [
      ...document.querySelectorAll<HTMLElement>(
        `${selector} :is(button, a, input:not([type=checkbox]), .captcha-note, .notice)`,
      ),
    ].filter(
      (element) =>
        element.checkVisibility() &&
        !element.closest(".site-honeypot, .terms-check, p:not(.captcha-note)"),
    );
    for (const text of document.querySelectorAll<HTMLElement>(
      `${selector} :is(label, h1, h2, li, p, .notice, .login-help a)`,
    ))
      if (
        text.checkVisibility() &&
        !text.matches(".site-honeypot") &&
        text.scrollWidth > text.clientWidth + 1 &&
        getComputedStyle(text).display !== "inline"
      )
        found.push(`text "${text.textContent?.trim().slice(0, 30)}" is cut`);
    const boxes = items.map((element) => element.getBoundingClientRect());
    boxes.forEach((box, i) => {
      const name = `${items[i].tagName} "${items[i].textContent?.trim().slice(0, 30)}"`;
      if (box.left < -1 || box.right > width + 1) found.push(`${name} leaves the page`);
      if (!items[i].matches(".captcha-note, .notice") && box.height < 43.5)
        found.push(`${name} is ${box.height} px high`);
      if (items[i].scrollWidth > items[i].clientWidth + 2 && items[i].tagName === "BUTTON")
        found.push(`${name} is clipped`);
      boxes.slice(i + 1).forEach((other, j) => {
        const x = Math.min(box.right, other.right) - Math.max(box.left, other.left);
        const y = Math.min(box.bottom, other.bottom) - Math.max(box.top, other.top);
        if (x > 1 && y > 1 && !items[i].contains(items[i + 1 + j]))
          found.push(`${name} overlaps ${items[i + 1 + j].tagName}`);
      });
    });
    return found;
  }, scope);

test.describe.serial("sign-in methods", () => {
  test("email code, a new code and clear messages", async ({ page }) => {
    await page.goto("/login?sso=denied");
    await expect(page.getByText("We could not sign you in this way.")).toBeVisible();
    await expect(page.locator(".sso-button")).toHaveCount(0);
    await field(page).fill("9876543210");
    // Without a WhatsApp key the page never promises a WhatsApp code.
    await expect(page.getByRole("button", { name: "Email me a code" })).toBeVisible();
    await field(page).fill("nobody@unknown.test");
    await page.getByRole("button", { name: "Email me a code" }).click();
    await expect(page.locator("#identifier-error")).toHaveText(
      "This email address is not registered with us.",
    );
    await field(page).fill(EMAIL);
    await expect(page.locator("#identifier-error")).toHaveCount(0);
    const before = (await mailedCodes()).length;
    await page.getByRole("button", { name: "Email me a code" }).click();
    await expect(page.getByRole("button", { name: /Send a new code in/ })).toBeDisabled();
    await page.getByLabel("Sign-in code").fill("000000");
    await page.getByRole("button", { name: "Verify & sign in" }).click();
    await expect(page.getByText("Invalid or expired code")).toBeVisible();
    await expect.poll(async () => (await mailedCodes()).length).toBe(before + 1);
    await expect(page.getByRole("button", { name: "Send a new code", exact: true })).toBeEnabled({ timeout: 40_000 });
    await page.getByRole("button", { name: "Send a new code", exact: true }).click();
    await expect.poll(async () => (await mailedCodes()).length).toBe(before + 2);
    await page.getByLabel("Sign-in code").fill((await mailedCodes()).at(-1)!);
    await page.getByRole("button", { name: "Verify & sign in" }).click();
    await expect(page).not.toHaveURL(/\/login/);
  });

  test("configured methods appear and start at the real provider", async ({ page, browser }) => {
    await signInAdmin(page);
    await page.goto("/admin/settings");
    await page.getByRole("button", { name: "Configure provider" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Provider", exact: true }).click();
    await page.getByRole("textbox", { name: "Search Provider" }).fill("comp");
    await page.getByRole("option", { name: /Company SSO/ }).click();
    await dialog.getByLabel("Staff email domains").fill("staff.labsarthi.test");
    await dialog.getByLabel("Issuer URL").fill("https://accounts.zoho.in");
    await dialog.getByLabel("Client ID").fill("fixture-client");
    await dialog.getByLabel("Client secret").fill("fixture-secret");
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    for (const provider of ["google", "microsoft", "zoho"])
      await save(page, { action: "save-sso", provider, clientId: "fixture-client", clientSecret: "fixture-secret" });
    await page.reload();
    await expect(page.getByText("Company SSO (own staff), Google, Microsoft, Zoho")).toBeVisible();

    const visitor = await browser.newPage();
    for (const [name, host] of [
      ["Google", "accounts.google.com"],
      ["Microsoft", "login.microsoftonline.com"],
      ["Zoho", "accounts.zoho.in"],
    ]) {
      // Routes do not catch redirects, so stop at the app's own answer: nothing reaches the provider.
      let target = "";
      await visitor.route(`**/auth/${name.toLowerCase()}/redirect`, async (route) => {
        const answer = await route.fetch({ maxRedirects: 0 });
        target = answer.headers().location ?? "";
        await route.fulfill({ body: "provider page" });
      });
      await visitor.goto("/login");
      await visitor.getByRole("link", { name: `Continue with ${name}` }).click();
      await expect(visitor.getByText("provider page")).toBeVisible();
      const url = new URL(target);
      expect(url.host).toBe(host);
      expect(url.searchParams.get("redirect_uri")).toBe(
        `${process.env.E2E_BASE_URL}/auth/${name.toLowerCase()}/callback`,
      );
      expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    }
    await visitor.route("https://accounts.zoho.in/**", (route) =>
      route.fulfill({ body: "provider page" }),
    );
    await visitor.goto("/login");
    await visitor.getByRole("button", { name: "Company SSO" }).click();
    await expect(visitor.getByText("Enter your work email address first")).toBeVisible();
    await field(visitor).fill("someone@unknown.test");
    await visitor.getByRole("button", { name: "Company SSO" }).click();
    await expect(visitor.getByText("Company sign-in is not configured")).toBeVisible();
    await field(visitor).fill("me@staff.labsarthi.test");
    await visitor.getByRole("button", { name: "Company SSO" }).click();
    await visitor.waitForURL("https://accounts.zoho.in/**");
    expect(new URL(visitor.url()).searchParams.get("redirect_uri")).toBe(
      `${process.env.E2E_BASE_URL}/auth/company/callback`,
    );
    await visitor.close();
  });

  // Google is replaced on both sides: this script here, its server answer in scripts/e2e-server.mjs.
  test("layout with every method and the security check", async ({ page, browser }) => {
    test.setTimeout(540_000);
    let score = 0.9;
    const google = (target: Page) =>
      target.route("https://www.google.com/recaptcha/api.js?**", (route) =>
        route.fulfill({
          contentType: "text/javascript",
          body: `const badge = document.createElement("div");
            badge.className = "grecaptcha-badge";
            document.body.append(badge);
            window.grecaptcha = {
              ready: (run) => run(),
              execute: async (key, { action }) => "fake:" + action + ":${score}",
            };`,
        }),
      );
    await google(page);
    await signInAdmin(page);
    await page.goto("/admin/settings");
    const keys = page.getByRole("dialog");
    await page.getByRole("button", { name: "Security check", exact: true }).click();
    await keys.getByLabel("Site key").fill("fixture-site-key");
    await keys.getByLabel("Secret key").fill("fixture-secret");
    await keys.getByLabel("Minimum score").fill("0.95");
    await keys.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("The key test failed")).toBeVisible();
    await keys.getByLabel("Minimum score").fill("0.3");
    await keys.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    mkdirSync(SHOTS, { recursive: true });
    const failures: string[] = [];
    for (const colorScheme of ["light", "dark"] as const)
      for (const [width, height] of SIZES) {
        // The pages are always white: a few sizes are enough to prove it in dark mode.
        const usual = [320, 390, 820, 1366, 1920].includes(width);
        if (colorScheme === "dark" && !usual) continue;
        const context = await browser.newContext({
          viewport: { width, height },
          colorScheme,
        });
        const visitor = await context.newPage();
        await google(visitor);
        for (const [name, path, scope] of [
          ["code", "/login", ".login-page"],
          ["password", "/login/password", ".login-page"],
          ["signup", "/signup", ".login-page"],
        ]) {
          await visitor.goto(path);
          await expect(visitor.locator(".captcha-note")).toBeVisible();
          await visitor.waitForTimeout(400);
          const look = await visitor.evaluate(() => {
            const input = document.querySelector<HTMLInputElement>(
              ".login-card input",
            )!;
            input.focus();
            const style = getComputedStyle(input);
            return {
              logos: [...document.querySelectorAll(".brand")].filter((logo) =>
                logo.checkVisibility(),
              ).length,
              extra: document.documentElement.scrollHeight - window.innerHeight,
              ring: style.outlineStyle !== "none" || !/inset|none/.test(style.boxShadow),
              white: getComputedStyle(
                document.querySelector(".login-card")!,
              ).backgroundColor,
              newTabs: [
                ...document.querySelectorAll(
                  '.login-page a[target="_blank"]:not(.terms-check a, .captcha-note a)',
                ),
              ].length,
            };
          });
          const at = `${name} ${width}x${height} ${colorScheme}`;
          if (look.logos !== 1) failures.push(`${at}: ${look.logos} logos`);
          if (look.ring) failures.push(`${at}: double focus ring`);
          if (look.white !== "rgb(255, 255, 255)") failures.push(`${at}: not white`);
          if (look.newTabs) failures.push(`${at}: link opens a new tab`);
          if (width >= 1024 && height >= 720 && look.extra > 1)
            failures.push(`${at}: ${look.extra} px too high`);
          if (name === "code")
            expect(
              await visitor
                .locator(".sso-button img")
                .evaluate((image: HTMLImageElement) => image.naturalWidth),
            ).toBeGreaterThan(0);
          for (const problem of await problems(visitor, scope))
            failures.push(`${name} ${width} ${colorScheme}: ${problem}`);
          await visitor.screenshot({ path: join(SHOTS, `${name}-${width}-${colorScheme}.png`), fullPage: true });
          if (name !== "signup") continue;
          // Second step and an error, without creating anything.
          await visitor.route("**/api/signup", (route) =>
            route.request().postDataJSON().action === "verify"
              ? route.fulfill({
                  status: 400,
                  json: { error: "This code is wrong or has expired. Request a new code and try again." },
                })
              : route.fulfill({ json: { requestId: "00000000-0000-4000-8000-000000000000" } }),
          );
          await visitor.getByLabel("Owner name", { exact: true }).fill("A very long owner name for the layout check ".repeat(3));
          await visitor.getByLabel("Lab name", { exact: true }).fill("Layout lab");
          await visitor.getByLabel("Email", { exact: true }).fill(`owner@${"a".repeat(60)}.example.in`);
          await visitor.getByLabel("Indian mobile", { exact: true }).fill("9876543210");
          await visitor.getByLabel("City", { exact: true }).fill("New Delhi");
          await visitor.getByRole("checkbox").check();
          await visitor.getByRole("button", { name: "Send verification code" }).click();
          await visitor.getByLabel("Verification code", { exact: true }).fill("000000");
          await visitor.getByRole("button", { name: "Generate password" }).click();
          await expect(visitor.getByLabel("Password (optional)")).toHaveValue(/^.{16}$/);
          await visitor.getByRole("button", { name: "Verify and start trial" }).click();
          await expect(visitor.getByText("This code is wrong")).toBeVisible();
          for (const problem of await problems(visitor, scope))
            failures.push(`signup step 2 ${width} ${colorScheme}: ${problem}`);
          await visitor.screenshot({ path: join(SHOTS, `signup2-${width}-${colorScheme}.png`), fullPage: true });
        }
        await context.close();
        if (!usual) continue;
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme });
        await page.reload();
        await expect(page.getByRole("heading", { name: "Sign-in methods" })).toBeVisible();
        for (const problem of await problems(page, ".panel:has(h2)"))
          failures.push(`settings ${width} ${colorScheme}: ${problem}`);
        await page.locator(".panel", { hasText: "Sign-in methods" }).last()
          .screenshot({ path: join(SHOTS, `settings-${width}-${colorScheme}.png`) });
      }
    expect(failures).toEqual([]);

    // A low score is refused with a plain message; the next try with a good one works.
    score = 0.1;
    const visitor = await browser.newPage();
    await google(visitor);
    await visitor.goto("/login");
    await expect(visitor.locator(".grecaptcha-badge")).toBeHidden();
    await field(visitor).fill(EMAIL);
    const before = (await mailedCodes()).length;
    await visitor.getByRole("button", { name: "Email me a code" }).click();
    await expect(visitor.getByText("We could not confirm this request.")).toBeVisible();
    expect((await mailedCodes()).length).toBe(before);
    score = 0.9;
    await visitor.reload();
    await field(visitor).fill(EMAIL);
    await visitor.getByRole("button", { name: "Email me a code" }).click();
    await expect.poll(async () => (await mailedCodes()).length).toBe(before + 1);
    await visitor.getByLabel("Sign-in code").fill((await mailedCodes()).at(-1)!);
    await visitor.getByRole("button", { name: "Verify & sign in" }).click();
    await expect(visitor).not.toHaveURL(/\/login/);
    await visitor.close();

    await page.setViewportSize({ width: 1366, height: 900 });
    await page.getByRole("button", { name: "Turn off", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Method", exact: true }).click();
    await page.getByRole("textbox", { name: "Search Method" }).fill("secur");
    await page.getByRole("option", { name: "Security check" }).click();
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.goto("/login");
    await expect(page.locator(".captcha-note")).toHaveCount(0);
  });
});
