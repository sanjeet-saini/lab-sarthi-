import { randomUUID } from "node:crypto";
import { link, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "playwright-core";
import { eq } from "drizzle-orm";
import { reports } from "../db/schema";
import { withLab } from "../db/tenant";
import type { ReportSnapshot } from "../results/review";
import { PublicError } from "../http-error";
import { renderReportHtml, reportDataRoot } from "./render";

let renderQueue = Promise.resolve();
async function queued<T>(job: () => Promise<T>): Promise<T> {
  const previous = renderQueue;
  let release!: () => void;
  renderQueue = new Promise<void>((done) => {
    release = done;
  });
  await previous;
  try {
    return await job();
  } finally {
    release();
  }
}
export async function renderReportPdf(
  labId: string,
  reportId: string,
): Promise<string> {
  if (!/^[a-f\d-]{36}$/i.test(labId) || !/^[a-f\d-]{36}$/i.test(reportId))
    throw new PublicError("Invalid report");
  return queued(async () => {
    const report = await withLab(
      labId,
      async (tx) =>
        (
          await tx
            .select()
            .from(reports)
            .where(eq(reports.id, reportId))
            .limit(1)
        )[0],
    );
    if (!report || report.revoked || report.superseded)
      throw new PublicError("Report not found", 404);
    const snapshot = report.snapshot as unknown as ReportSnapshot;
    if (snapshot.lab?.id !== labId || !snapshot.tests?.length)
      throw new PublicError("The approved report is incomplete");
    const directory = resolve(reportDataRoot(), "reports", labId);
    const file = resolve(directory, `${reportId}.pdf`);
    try {
      if (
        (await stat(file)).isFile() &&
        (await readFile(file)).subarray(0, 5).toString() === "%PDF-"
      )
        return file;
      throw new PublicError("The saved report file is invalid");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    // An archived PDF may be regenerated from its original approved snapshot.
    if (!snapshot.formatVersion) {
      const print = snapshot.settings.print;
      print.template = print.template === "classic" ? "classic-legacy" : print.template ?? "modern";
    }
    const html = await renderReportHtml(snapshot, report.token);
    const bytes=await printReportBytes(html);
    await mkdir(directory, { recursive: true });
    const temporary = resolve(directory, `.${reportId}.${randomUUID()}.tmp`);
    try {
      await writeFile(temporary, bytes, { flag: "wx", mode: 0o600 });
      try {
        await link(temporary, file);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      }
    } finally {
      await rm(temporary, { force: true });
    }
    return file;
  });
}

async function printReportBytes(html:string){
    const noSandbox = (process.env.CHROMIUM_NO_SANDBOX ?? "true") === "true";
    const browser = await chromium.launch({
      chromiumSandbox: !noSandbox,
      executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || undefined,
      headless: true,
      args: ["--disable-dev-shm-usage", ...(noSandbox ? ["--no-sandbox"] : [])],
    });
    let bytes: Buffer;
    try {
      const context = await browser.newContext({
        javaScriptEnabled: false,
        offline: true,
      });
      await context.route("**/*", (route) =>
        route.request().url().startsWith("data:")
          ? route.continue()
          : route.abort(),
      );
      const page = await context.newPage();
      await page.setContent(html, { waitUntil: "load", timeout: 20_000 });
      await page.evaluate(() => document.fonts.ready);
      const classic = html.includes('data-template="classic"');
      let headerTemplate = "<span></span>";
      let footerTemplate = '<div style="font-family:sans-serif;font-size:8px;text-align:center;width:100%;color:#647b83">Page <span class="pageNumber"></span> / <span class="totalPages"></span></div>';
      let margin;
      if (classic) {
        // Native print margins reserve the measured header and footer on each
        // sheet, including pages produced by a single oversized result table.
        await page.emulateMedia({media:"print"});
        const bands = await page.evaluate(() => {
          const header = document.querySelector<HTMLElement>(".classic-header")!;
          const footer = document.querySelector<HTMLElement>(".classic-footer")!;
          // Keep banner uploads intact. Crop A4 artwork to its matching paper band.
          for (const img of document.querySelectorAll<HTMLImageElement>(".paper img")) {
            const ratio = img.naturalWidth / img.naturalHeight;
            if (Math.abs(ratio - 210 / 297) < 0.035) img.classList.add("full-sheet");
          }
          const top = Math.ceil(header.getBoundingClientRect().height);
          const bottom = Math.ceil(footer.getBoundingClientRect().height);
          footer.insertAdjacentHTML("afterbegin", '<div class="page-count">Page <span class="pageNumber"></span> of <span class="totalPages"></span></div>');
          const css = document.getElementById("classic-style")!.textContent;
          header.remove();
          footer.remove();
          return {header:header.outerHTML,footer:footer.outerHTML,top,bottom,css};
        });
        const styles = `<style>${bands.css}
          #header,#footer{padding:0!important}
          .classic-header,.classic-footer{width:192mm;margin:0 auto;font:9pt/1.2 Arial,sans-serif}
          .classic-footer{position:relative}.page-count{position:absolute;right:3mm;top:1mm;font:7pt Arial,sans-serif}
        </style>`;
        headerTemplate = styles + bands.header;
        footerTemplate = styles + bands.footer;
        margin = {top:bands.top+"px",bottom:bands.bottom+"px",left:"9mm",right:"9mm"};
      }
      bytes = await page.pdf({
        format: "A4",
        printBackground: true,
        preferCSSPageSize: true,
        displayHeaderFooter: true,
        margin,
        headerTemplate,
        footerTemplate,
      });
    } finally {
      await browser.close();
    }
  return bytes;
}
export function previewReportBytes(html:string){ return queued(()=>printReportBytes(html)); }
