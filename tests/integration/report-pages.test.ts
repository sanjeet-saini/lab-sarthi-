import { expect, it } from "vitest";
import { writeFile, mkdir } from "node:fs/promises";
import { PDFParse } from "pdf-parse";
import { exampleReport } from "../helpers/classic-report";
import { renderReportHtml } from "../../src/server/report/render";
import { previewReportBytes } from "../../src/server/report/pdf";

it.each(
  [["CBC"], ["CBC", "LFT", "KFT", "LIPID", "THYROID", "GLU_F"]].map(
    (codes) => ({ codes }),
  ),
)(
  "prints the compact panel with repeated identity and page counts: $codes",
  async ({ codes }) => {
    const report = exampleReport(codes);
    report.settings.print.footerLines="Wish you good health";
    report.settings.print.noteText="Home sample collection available";
    report.settings.print.noteColour="#ab1234";
    const pages: number[] = [];
    const layouts =
      codes.length === 1
        ? ["modern", "classic"]
        : ["modern", "separate", "classic"];
    for (const layout of layouts) {
      const template = layout === "modern" ? "modern" : "classic";
      report.settings.print.template = template;
      report.settings.print.testPages = layout === "separate";
      const bytes = await previewReportBytes(
        await renderReportHtml(report, "AAAAAAAAAAAAAAAAAAAAAA"),
      );
      const parser = new PDFParse({ data: new Uint8Array(bytes) });
      try {
        const result = await parser.getText();
        pages.push(result.total);
        expect(result.text).toContain("Home sample collection available");expect(result.text).toContain("Wish you good health");
        expect(result.text).toContain("Your report in simple words");
        if (template === "classic") {
          for (const page of result.pages) {
            expect(page.text).toContain("UHID NO/Visit ID");
            expect(page.text).toContain("Dr Example");
            expect(page.text).toContain(`Page ${page.num} of ${result.total}`);
          }
          if (layout === "separate") expect(result.total).toBe(codes.length);
          else
            expect(result.total).toBeLessThanOrEqual(
              codes.length === 1 ? 1 : 3,
            );
        }
      } finally {
        await parser.destroy();
      }
    }
    const counts = Object.fromEntries(
      layouts.map((layout, index) => [layout, pages[index]]),
    );
    if (process.env.WRITE_REPORT_SAMPLES === "1" && codes.length === 6) {
      await mkdir(".cache/classic-review", { recursive: true });
      await writeFile(
        ".cache/classic-review/six-test-counts.json",
        JSON.stringify({ codes, counts }),
      );
    }
  },
  60000,
);
