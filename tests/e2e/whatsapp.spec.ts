import { test, expect } from "@playwright/test";
import { createLab, signInAdmin } from "./helpers";
test("owner pairs the lab phone, sees its identity and disconnects at 360 px", async ({
  page,
  browser,
}) => {
  const ctx = await browser.newContext({
    baseURL: process.env.E2E_BASE_URL,
    viewport: { width: 360, height: 800 },
  });
  try {
    const owner = await ctx.newPage();
    await signInAdmin(page);
    await createLab(page, owner);
    let status = "disconnected",
      notice = false;
    let tests = 0;
    await owner.route("**/api/whatsapp", async (r) => {
      if (r.request().method() === "POST") {
        const b = r.request().postDataJSON();
        if (b.action === "connect") {
          status = "pairing";
          notice = b.accept;
        }
        if (b.action === "test") tests++;
        if (b.action === "disconnect") status = "disconnected";
        return r.fulfill({ json: { ok: true } });
      }
      return r.fulfill({
        json: {
          status,
          notice,
          labId: "example",
          settings: {},
          templates: [],
          linkedName: "Lab phone",
          linkedNumber: "919876543210",
          qr:
            status === "pairing" ? "data:image/png;base64,iVBORw0KGgo=" : null,
        },
      });
    });
    await owner.goto("/settings/whatsapp");
    await expect(
      owner.getByRole("button", { name: "Connect WhatsApp" }),
    ).toBeDisabled();
    await owner.getByLabel(/I understand this is an unofficial/).check();
    await owner.getByRole("button", { name: "Connect WhatsApp" }).click();
    await expect(
      owner.getByAltText("Scan with WhatsApp Linked devices"),
    ).toBeVisible();
    status = "connected";
    await expect(owner.getByText(/Connected · Lab phone/)).toBeVisible();
    await owner
      .getByRole("button", { name: "Send test message to me" })
      .click();
    await expect.poll(() => tests).toBe(1);
    await owner
      .getByRole("button", { name: "Disconnect", exact: true })
      .click();
    await expect(
      owner.getByRole("button", { name: "Connect WhatsApp" }),
    ).toBeEnabled();
    expect(
      await owner.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  } finally {
    await ctx.close();
  }
});
