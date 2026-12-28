import { createLab, signInAdmin, assertLayout } from "./helpers";
import { test, expect } from "@playwright/test";
import { PDFParse } from "pdf-parse";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { exampleReport } from "../helpers/classic-report";
import { renderReportHtml } from "../../src/server/report/render";
import { previewReportBytes } from "../../src/server/report/pdf";
import { makeSummary } from "../../src/lib/patient-summary";
const token = "AAAAAAAAAAAAAAAAAAAAAA";
const originalData = process.env.DATA_DIR;
test.beforeAll(async ({ browser }, info) => {
  const root = resolve(info.outputPath("synthetic-assets"));
  process.env.DATA_DIR = root;
  const directory = join(
    root,
    "uploads",
    "91000000-0000-4000-8000-000000000001",
  );
  await mkdir(directory, { recursive: true });
  const page = await browser.newPage();
  try {
    for (const label of ["Signature specimen", "DEMO LAB"]) {
      const png = await page.evaluate((label) => {
        const canvas = document.createElement("canvas");
        canvas.width = label === "DEMO LAB" ? 140 : 300;
        canvas.height = 100;
        const ctx = canvas.getContext("2d")!;
        ctx.textAlign = "center";
        ctx.fillStyle = "#222";
        if (label === "DEMO LAB") {
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(70, 50, 46, 0, 2 * Math.PI);
          ctx.stroke();
        }
        ctx.font =
          label === "DEMO LAB" ? "bold 15px Arial" : "italic 26px Georgia";
        ctx.fillText(label, canvas.width / 2, 56);
        return canvas.toDataURL("image/png").split(",")[1];
      }, label);
      await writeFile(
        join(directory, label === "DEMO LAB" ? "seal.png" : "signature.png"),
        Buffer.from(png, "base64"),
      );
    }
  } finally {
    await page.close();
  }
});
test.afterAll(() => {
  if (originalData === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = originalData;
});
for (const testPages of [false, true]) {
  test(
    "Classic four-test PDF, " +
      (testPages ? "separate pages" : "flowing pages"),
    async ({ page }) => {
      const report = exampleReport(["CBC", "LFT", "LIPID", "THYROID"]);
      report.settings.print.testPages = testPages;
      report.settings.print.accreditationLogo = `uploads/${report.lab.id}/seal.png`;
      report.settings.print.accreditationNumber = "Sample seal";
      report.signatories[0].image = `uploads/${report.lab.id}/signature.png`;
      report.summary = makeSummary(report.tests, "both", true);
      report.pendingTests = ["Example send-out assay"];
      const html = await renderReportHtml(report, token);
      await page.setViewportSize({ width: 360, height: 760 });
      await page.setContent(html);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(360);
      await expect(page.locator(".results td b")).toHaveText(["212"]);
      await expect(
        page.getByRole("img", { name: "Scan to verify report" }),
      ).toBeVisible();
      await expect(
        page.getByRole("img", { name: "Visit barcode" }),
      ).toBeVisible();
      await expect(
        page.getByRole("img", { name: "Signature", exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole("img", { name: "Accreditation", exact: true }),
      ).toBeVisible();
      await expect(page.locator("section[lang=hi]")).toBeVisible();
      const bytes = await previewReportBytes(html);
      const pdf = new PDFParse({ data: new Uint8Array(bytes) });
      try {
        const parsed = await pdf.getText();
        if (testPages) expect(parsed.total).toBe(4);
        else expect(parsed.total).toBeLessThan(4);
        for (const p of parsed.pages) {
          for (const text of [
            "Sample Patient",
            "DEMO.00000001/DEMO.1",
            "Test Name",
            "Result",
            "Unit",
            "Bio. Ref. Range",
            "Method",
            "Dr Example",
            "Consultant Pathologist",
            "Sample seal",
            `Page ${p.num} of ${parsed.total}`,
          ])
            expect(p.text).toContain(text);
        }
        const last = parsed.pages.at(-1)!.text;
        for (const text of [
          "Printed On",
          "Sample Processed at",
          "Example send-out assay",
          "*** End Of Report ***",
          "Disclaimer",
        ])
          expect(last).toContain(text);
        expect(parsed.text.indexOf("Your report in simple words")).toBeLessThan(
          parsed.text.indexOf("*** End Of Report ***"),
        );
        expect(parsed.text.normalize("NFC")).toContain("आसान");
        expect(parsed.text).toContain("Non-HDL cholesterol");
        expect(parsed.text).toContain("SGOT/SGPT ratio");
        if (process.env.WRITE_REPORT_SAMPLES === "1") {
          const name = testPages ? "classic-per-test" : "classic-flow";
          await mkdir("qa/report-samples", { recursive: true });
          await writeFile(join("qa/report-samples", name + ".pdf"), bytes);
          const images = await pdf.getScreenshot({ scale: 1.25 });
          await mkdir(".cache/classic-review", { recursive: true });
          for (const p of images.pages)
            await writeFile(
              join(".cache/classic-review", name + "-" + p.pageNumber + ".png"),
              p.data,
            );
        }
      } finally {
        await pdf.destroy();
      }
    },
  );
}
test("360 px print settings preview uses the selected layout and Cancel restores saved values", async ({
  page,
  browser,
}) => {
  await signInAdmin(page);
  const owner = await browser.newContext({
    baseURL: process.env.E2E_BASE_URL,
    viewport: { width: 360, height: 800 },
  });
  try {
    const screen = await owner.newPage();
    await createLab(page, screen, { name: "Example Preview Lab" });
    await screen.goto("/settings/print");
    await screen.getByRole("button", { name: "Edit print options" }).click();
    const dialog = screen.getByRole("dialog");
    await expect(
      dialog.getByRole("button", { name: "Template", exact: true }),
    ).toHaveText(/Classic/);
    await expect(dialog.getByTitle("Sample print preview")).toBeVisible();
    await assertLayout(screen);
    await dialog
      .getByRole("button", {
        name: "Start each test on a new page",
        exact: true,
      })
      .click();
    await dialog
      .getByRole("textbox", { name: "Search Start each test on a new page" })
      .fill("Enabled");
    await dialog.getByRole("option", { name: "Enabled", exact: true }).click();
    await expect(dialog.getByRole("status")).toContainText("2 pages");
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    await screen.getByRole("button", { name: "Edit print options" }).click();
    await expect(
      screen.getByRole("button", {
        name: "Start each test on a new page",
        exact: true,
      }),
    ).toHaveText(/Disabled/);
  } finally {
    await owner.close();
  }
});
test("oversized tests continue under repeated patient and column headers", async () => {
  const report = exampleReport(["CBC"]);
  const item = report.tests[0];
  item.parameters = Array.from({ length: 140 }, (_, i) => ({
    ...item.parameters[0],
    name: "Long panel row " + String(i + 1).padStart(3, "0"),
  }));
  report.settings.print.includeSummary = false;
  const pdf = new PDFParse({
    data: new Uint8Array(
      await previewReportBytes(await renderReportHtml(report, token)),
    ),
  });
  try {
    const parsed = await pdf.getText();
    expect(parsed.total).toBeGreaterThan(1);
    for (const p of parsed.pages)
      for (const label of ["UHID NO/Visit ID", "Bio. Ref. Range", "Dr Example"])
        expect(p.text).toContain(label);
    expect(parsed.text.match(/Long panel row \d+/g)).toHaveLength(140);
    expect(parsed.text).not.toContain("Your report in simple words");
  } finally {
    await pdf.destroy();
  }
});
