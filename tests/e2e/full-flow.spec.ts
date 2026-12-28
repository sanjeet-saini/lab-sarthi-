import { PDFParse } from "pdf-parse";
import { test, expect } from "@playwright/test";
import {
  createLab,
  collectAllSamples,
  registerPatient,
  setPrice,
  signIn,
  signInAdmin,
} from "./helpers";

test("super admin creates a lab, owner bills and collects, results are approved and a private PDF is shared", async ({
  browser,
}) => {
  const contextOptions = {
    baseURL: process.env.E2E_BASE_URL,
    acceptDownloads: true,
  };
  const adminContext = await browser.newContext(contextOptions);
  const ownerContext = await browser.newContext(contextOptions);
  try {
    const admin = await adminContext.newPage();
    const owner = await ownerContext.newPage();
    await signInAdmin(admin);
    const account = await createLab(admin, owner, {
      name: "E2E पूर्ण देखभाल Laboratory",
      credit: "100",
    });
    expect((await owner.request.post("/api/settings",{headers:{origin:new URL(owner.url()).origin},data:{action:"lab",input:{allowSinglePersonApproval:true}}})).ok()).toBe(true);
    const companyDomain = `${account.email.split("@")[0]}.example`;
    await owner.goto("/settings/lab");
    await owner.getByRole("button", { name: "Configure", exact: true }).click();
    const companyForm = owner.getByRole("dialog");
    await companyForm
      .getByLabel("Company email domain", { exact: true })
      .fill(companyDomain);
    await companyForm
      .getByLabel("HTTPS issuer URL", { exact: true })
      .fill("https://identity.example");
    await companyForm
      .getByLabel("Client ID", { exact: true })
      .fill("browser-fixture-client");
    await companyForm
      .getByLabel("Client secret", { exact: true })
      .fill("browser-fixture-secret");
    await companyForm
      .getByRole("button", { name: "Save", exact: true })
      .click();
    await expect(
      owner.getByText(`${companyDomain} · Pending platform approval`, {
        exact: true,
      }),
    ).toBeVisible();
    const pending = await owner.request.post("/api/auth", {
      headers: { origin: new URL(owner.url()).origin },
      data: { action: "company-sso", identifier: `staff@${companyDomain}` },
    });
    expect(pending.status()).toBe(400);
    await admin.goto("/admin/labs");
    const labRow = admin
      .getByRole("row")
      .filter({ hasText: "E2E पूर्ण देखभाल Laboratory" });
    await labRow.getByRole("button", { name: "Actions", exact: true }).click();
    await admin
      .getByRole("textbox", { name: "Search actions", exact: true })
      .fill("company");
    await admin
      .getByRole("button", { name: "Company SSO", exact: true })
      .click();
    await expect(
      admin
        .getByRole("dialog")
        .getByLabel("Company domain to approve", { exact: true }),
    ).toHaveValue(companyDomain);
    await admin
      .getByRole("dialog")
      .getByRole("button", { name: "Save", exact: true })
      .click();
    await expect(admin.getByRole("dialog")).toHaveCount(0);
    await owner.reload();
    await expect(
      owner.getByText(`${companyDomain} · Approved`, { exact: true }),
    ).toBeVisible();
    await owner.getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(owner).toHaveURL(/\/login/);
    await signIn(owner, account.email, account.password);
    await owner.goto("/tests");
    await owner.getByRole("button",{name:"Import result types"}).click();
    const importer = owner.getByRole("dialog",{name:"Import parameter result types"});
    await importer.getByLabel("Catalogue CSV").setInputFiles({
      name:"types.csv",mimeType:"text/csv",buffer:Buffer.from("Parameter,ResultType,TestCode\nS. Typhi O,text,WIDAL"),
    });
    await expect(importer.getByText("1 parameter row ready to import.")).toBeVisible();
    const imported = owner.waitForResponse(r=>r.url().endsWith("/api/catalog") && r.request().method()==="POST");
    await importer.getByRole("button",{name:"Save result types"}).click();
    expect((await imported).ok()).toBe(true);
    await expect(importer).toHaveCount(0);
    await owner.goto("/settings/print");
    const editPrint=owner.getByRole("button",{name:"Edit print options"});
    await editPrint.click();
    const printDialog=owner.getByRole("dialog",{name:"Print options"});
    await expect(printDialog.getByText("Sample PDF · 1 page",{exact:true})).toBeVisible();
    await printDialog.getByRole("button",{name:"New page for each department",exact:true}).click();
    await owner.getByRole("option",{name:"Enabled",exact:true}).click();
    await expect(printDialog.getByText("Sample PDF · 2 pages",{exact:true})).toBeVisible();
    await printDialog.getByRole("button",{name:"Cancel",exact:true}).click();
    await editPrint.click();
    await expect(printDialog.getByText("Sample PDF · 1 page",{exact:true})).toBeVisible();
    await printDialog.getByRole("button",{name:"Summary language",exact:true}).click();
    await owner.getByRole("option",{name:"English and Hindi",exact:true}).click();
    await printDialog.getByRole("button",{name:"Save",exact:true}).click();
    await expect(printDialog).toHaveCount(0);
    await setPrice(owner, "CBC", "450");
    await setPrice(owner, "LFT", "650");
    const bill = await registerPatient(owner, ["CBC", "LFT"], "हेमंत कुमार",{name:"Doctor Delivery",phone:"9876543222"});
    await owner.goto("/settings/wallet");
    await expect(owner.getByText("₹99.00", { exact: true })).toBeVisible();
    await expect(
      owner.getByText("One patient case report", { exact: false }),
    ).toBeVisible();
    await expect(owner.getByText("-₹1.00", { exact: true })).toBeVisible();
    await collectAllSamples(owner, bill.caseId, 2);
    await owner.goto(`/reports/entry/${bill.caseId}`);
    const numeric = owner.locator(".result-table input");
    const text = owner.locator(".result-table textarea");
    expect(await numeric.count()).toBeGreaterThan(0);
    for (const field of await numeric.all()) {
      const name = await field.getAttribute("aria-label");
      await field.fill(name === "Platelet count" ? "150000" : name === "WBC count" ? "5000" : name === "MCV" ? "90" : name === "MCHC" ? "33" : "5");
    }
    const hb = owner.getByRole("textbox",{name:"Hb",exact:true});
    for (const width of [1366,360]) {
      await owner.setViewportSize({width,height:800});
      await hb.fill("");
      await hb.pressSequentially("abc140");
      await expect(hb).toHaveValue("140");
      await expect(owner.getByRole("alert").filter({hasText:"please check for a typo"})).toBeVisible();
      await owner.getByRole("button",{name:"Save draft"}).click();
      await expect(owner.getByText(/Re-check Hb and enter a reason/)).toBeVisible();
    }
    await owner.getByLabel("I have re-checked, save anyway").check();
    await owner.getByLabel("Reason for override").fill("Specimen and instrument reading rechecked");
    for (const field of await text.all())
      await field.fill("E2E_RESULT_ONLY_4827");
    await owner
      .getByRole("button", { name: "Submit for review", exact: true })
      .click();
    await expect(owner).toHaveURL(/\/reports\/review$/);
    await owner.goto(`/reports/review/${bill.caseId}`);
    await expect(owner.getByText("Specimen and instrument reading rechecked")).toBeVisible();
    await owner.setViewportSize({width:1366,height:800});
    await owner
      .getByRole("button", { name: "Approve & generate report", exact: true })
      .click();
    await expect(owner).toHaveURL(/\/reports$/, { timeout: 60_000 });
    const reportRow = owner.locator(`tr[data-case-id="${bill.caseId}"]`);
    await expect(reportRow).toBeVisible();
    await reportRow
      .getByRole("button", { name: "Actions", exact: true })
      .click();
    const verification = owner
      .locator(".action-popover")
      .getByRole("link", { name: "View verification", exact: true });
    expect(await verification.getAttribute("target")).toBeNull();
    const verifyUrl = await verification.getAttribute("href");
    expect(verifyUrl).toMatch(/\/r\/[A-Za-z0-9_-]{22}$/);
    await owner.getByRole("button",{name:"Send on WhatsApp",exact:true}).click();
    const dialog=owner.getByRole("dialog",{name:"Send on WhatsApp"});
    const whatsapp=dialog.getByRole("link",{name:"Share with patient"});
    await expect(whatsapp).toHaveAttribute(
      "href",
      /^https:\/\/wa\.me\/919876543210\?text=/,
    );
    await expect(whatsapp).toHaveAttribute("target", "_blank");
    await dialog.getByRole("button",{name:"Close",exact:true}).last().click();
    const queued: { roles:string[]; cases:string[] }[]=[];
    await owner.route("**/api/whatsapp**",async route=>{
      const req=route.request();
      if(req.method()==="POST"){queued.push(req.postDataJSON());return route.fulfill({json:{ok:true}});}
      const response=await route.fetch(),value=await response.json();
      return route.fulfill({json:new URL(req.url()).searchParams.get("view")==="preview"?{...value,connected:true}:value});
    });
    for(const width of [1280,360]){
      await owner.setViewportSize({width,height:800});
      await reportRow.getByRole("button",{name:"Actions",exact:true}).click();
      await owner.getByRole("button",{name:"Send on WhatsApp",exact:true}).click();
      await expect(dialog.getByRole("textbox",{name:"Message preview"})).toHaveValue(/https?:/);
      await dialog.getByRole("button",{name:"Send",exact:true}).click();
      await expect(dialog.getByRole("status").filter({hasText:"Delivery request saved."})).toBeVisible();
      expect(queued.at(-1)?.cases).toEqual([bill.caseId]);expect(queued.at(-1)?.roles).toEqual(["patient","doctor"]);
      expect(await owner.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
      await dialog.getByRole("button",{name:"Close",exact:true}).last().click();
    }
    await owner.unroute("**/api/whatsapp**");
    await owner.setViewportSize({width:1280,height:800});
    const publicPage = await ownerContext.newPage();
    await publicPage.setViewportSize({width:360,height:800});
    await publicPage.goto(verifyUrl!);
    await expect(publicPage.getByRole("heading",{name:"Your report in simple words"})).toBeVisible();
    expect(await publicPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await expect(publicPage.getByText("हेमंत कुमार", { exact: true })).toHaveCount(
      0,
    );
    await expect(publicPage.locator("body")).not.toContainText("150000");
    await expect(publicPage.locator("body")).not.toContainText(
      "E2E_RESULT_ONLY_4827",
    );
    await expect(publicPage.locator("body")).toContainText(
      "E2E पूर्ण देखभाल Laboratory",
    );
    const downloadEvent = publicPage.waitForEvent("download");
    await publicPage.locator('a[href$="/pdf"]').click();
    const download = await downloadEvent;
    expect(download.suggestedFilename()).toMatch(/\.pdf$/i);
    const stream = await download.createReadStream();
    if (!stream) throw new Error("PDF download stream was unavailable");
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(Buffer.from(chunk));
    const bytes = Buffer.concat(chunks);
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
    expect(bytes.length).toBeGreaterThan(10000);
    const parser=new PDFParse({data:new Uint8Array(bytes)});
    try { expect((await parser.getText()).text).toContain("Your report in simple words"); }
    finally { await parser.destroy(); }
    await expect(publicPage.getByRole("heading",{name:"आपकी रिपोर्ट आसान शब्दों में"})).toBeVisible();
    await owner.keyboard.press("Escape");
    await reportRow
      .getByRole("button", { name: "Actions", exact: true })
      .click();
    await owner
      .getByRole("button", { name: "Revoke report link", exact: true })
      .click();
    await owner
      .getByRole("dialog")
      .getByLabel("Type REVOKE to confirm", { exact: true })
      .fill("REVOKE");
    await owner
      .getByRole("dialog")
      .getByRole("button", { name: "Save", exact: true })
      .click();
    await expect(reportRow).toContainText("Link revoked");
    expect((await owner.request.get(verifyUrl!)).status()).toBe(404);
    await owner.goto(`/reports/review/${bill.caseId}`);
    await owner
      .getByRole("button", { name: "Approve & generate report", exact: true })
      .click();
    await expect(owner).toHaveURL(/\/reports$/, { timeout: 60_000 });
    await reportRow
      .getByRole("button", { name: "Actions", exact: true })
      .click();
    const newUrl = await owner
      .locator(".action-popover")
      .getByRole("link", { name: "View verification", exact: true })
      .getAttribute("href");
    expect(newUrl).not.toBe(verifyUrl);
    expect((await owner.request.get(newUrl!)).status()).toBe(200);
    expect((await owner.request.get(verifyUrl!)).status()).toBe(404);
  } finally {
    await ownerContext.close();
    await adminContext.close();
  }
});
