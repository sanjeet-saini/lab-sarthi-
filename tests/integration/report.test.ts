import { randomUUID, randomBytes } from "node:crypto";
import { readFile, mkdir, rm, writeFile } from "node:fs/promises";
import { resolve, relative, isAbsolute } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { chromium } from "playwright-core";
import { eq } from "drizzle-orm";
import { PDFParse } from "pdf-parse";
import QRCode from "qrcode";
import { createTestDatabase, type TestDatabase } from "../helpers/pglite";
import {
  cases,
  invoices,
  labs,
  patients,
  reports,
  users,
} from "../../src/server/db/schema";
import { withLab, withPlatform } from "../../src/server/db/tenant";
import type { ReportSnapshot } from "../../src/server/results/review";
import { renderReportHtml } from "../../src/server/report/render";
import { renderReportPdf } from "../../src/server/report/pdf";
import { getReportDownload, readVerify } from "../../src/server/report/public";
import { whatsappLink } from "../../src/server/report/whatsapp";

const root = resolve(process.cwd(), ".cache", `report-tests-${randomUUID()}`);
const previousDataDir = process.env.DATA_DIR;
const previousAppUrl = process.env.APP_URL;
const previousTemp = {
  TEMP: process.env.TEMP,
  TMP: process.env.TMP,
  TMPDIR: process.env.TMPDIR,
};
const labId = randomUUID(),
  userId = randomUUID(),
  patientId = randomUUID(),
  invoiceId = randomUUID(),
  caseId = randomUUID(),
  reportId = randomUUID();
const token = randomBytes(16).toString("base64url");
const snapshot: ReportSnapshot = {
  lab: { id: labId, name: "Independent Medical Laboratory" },
  settings: {
    address: "A long laboratory address, Mathura, Uttar Pradesh",
    email: "lab@example.in",
    phone: "+91 9876543210",
    phone2: null,
    gstin: null,
    registration: "LAB-123",
    nabl: null,
    iso: null,
    accent: "#176b86",
    print: {
      template: "modern",
      qr: true,
      barcode: true,
      header: true,
      footer: true,
      colours: true,
      method: true,
      disclaimer: "Results require clinical correlation.",
      topMm: 16,
      bottomMm: 22,
    },
  },
  patient: {
    name: "राम कुमार",
    salutation: "Mr",
    ageDays: 10950,
    gender: "M",
    phone: "+91 9876543210",
    address: "A long patient address in Mathura",
  },
  invoice: {
    number: "LAB/26-27/000001",
    createdAt: "2026-11-17T05:30:00.000Z",
    doctorName: "Dr Referring",
  },
  tests: [
    {
      id: randomUUID(),
      itemId: randomUUID(),
      name: "Complete blood count",
      code: "CBC",
      sampleType: "EDTA blood",
      method: "Validated analyser",
      tatHours: 24,
      parameters: [
        {
          id: randomUUID(),
          name: "Haemoglobin",
          unit: "g/dL",
          value: "17.9",
          flag: "H",
          reference: "13.5–17.5",
          interpretation: "Clinical correlation required",
        },
        {
          id: randomUUID(),
          name: "Platelets",
          unit: "/µL",
          value: "140000",
          flag: "L",
          reference: "150000–400000",
          interpretation: null,
        },
      ],
    },
  ],
  signatories: [
    {
      name: "Dr Pathologist",
      qualification: "MD Pathology",
      image: null,
      approving: true,
    },
    {
      name: "Lab Technician",
      qualification: "DMLT",
      image: null,
      approving: false,
    },
  ],
  samples: [
    {
      accession: "261117-0001",
      sampleType: "EDTA blood",
      collectedAt: "2026-11-17T05:40:00.000Z",
    },
  ],
  approvedAt: "2026-11-17T06:00:00.000Z",
  approverName: "Dr Pathologist",
};

describe("approved report rendering and public access", () => {
  let database: TestDatabase;
  beforeAll(async () => {
    process.env.DATA_DIR = root;
    process.env.APP_URL = "https://app.labsarthi.in";
    // Graphics drivers may keep cache handles after Chromium exits. Keep that
    // runtime cache outside the disposable report fixture directory, on E:.
    const temporary = resolve(
      process.cwd(),
      ".cache",
      "qa-tmp",
      "report-browser",
    );
    await mkdir(temporary, { recursive: true });
    process.env.TEMP = temporary;
    process.env.TMP = temporary;
    process.env.TMPDIR = temporary;
    database = await createTestDatabase();
    await withPlatform(async (tx) => {
      await tx.insert(labs).values({ id: labId, name: snapshot.lab.name });
      await tx.insert(users).values({
        id: userId,
        labId,
        email: "report-pathologist@example.in",
        labRole: "pathologist",
      });
      await tx.insert(patients).values({
        id: patientId,
        labId,
        name: snapshot.patient.name,
        ageDays: snapshot.patient.ageDays,
        gender: snapshot.patient.gender,
      });
      await tx.insert(invoices).values({
        id: invoiceId,
        labId,
        patientId,
        number: snapshot.invoice.number,
        idempotencyKey: randomUUID(),
      });
      await tx.insert(cases).values({
        id: caseId,
        labId,
        invoiceId,
        patientId,
        stage: "report_ready",
      });
      await tx.insert(reports).values({
        id: reportId,
        labId,
        caseId,
        token,
        approvedBy: userId,
        snapshot: snapshot as unknown as Record<string, unknown>,
        pdfPath: resolve(root, "reports", labId, `${reportId}.pdf`),
      });
    });
  });
  afterAll(async () => {
    await database?.close();
    if (previousDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = previousDataDir;
    if (previousAppUrl === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = previousAppUrl;
    for (const name of ["TEMP", "TMP", "TMPDIR"] as const) {
      if (previousTemp[name] === undefined) delete process.env[name];
      else process.env[name] = previousTemp[name];
    }
    const ownedPath = relative(resolve(process.cwd(), ".cache"), root);
    if (
      process.env.KEEP_REPORT_QA !== "true" &&
      ownedPath &&
      !ownedPath.startsWith("..") &&
      !isAbsolute(ownedPath)
    )
      // Windows graphics-driver caches can release their handles shortly after
      // Chromium closes. Retry deletion without stopping unrelated processes.
      await rm(root, {
        recursive: true,
        force: true,
        maxRetries: 10,
        retryDelay: 250,
      });
  });

  it("verify page shows initials and no result values", async () => {
    const verification = await readVerify(token);
    expect(verification).toMatchObject({
      labName: snapshot.lab.name,
      patientInitials: "र. क.",
      ageDays: 10950,
      gender: "M",
      testNames: ["Complete blood count"],
      status: "Genuine",
    });
    const output = JSON.stringify(verification);
    expect(output).not.toContain("17.9");
    expect(output).not.toContain("140000");
    expect(output).not.toContain("राम कुमार");
    expect(output).not.toContain("9876543210");
  });

  it("revoked token returns no verify record or download (routes return 404)", async () => {
    await withLab(labId, (tx) =>
      tx.update(reports).set({ revoked: true }).where(eq(reports.id, reportId)),
    );
    expect(await readVerify(token)).toBeNull();
    expect(await getReportDownload(token)).toBeNull();
    const { GET } = await import("../../src/app/r/[token]/pdf/route");
    expect(
      (
        await GET(new Request(`https://app.labsarthi.in/r/${token}/pdf`), {
          params: Promise.resolve({ token }),
        })
      ).status,
    ).toBe(404);
    await withLab(labId, (tx) =>
      tx
        .update(reports)
        .set({ revoked: false })
        .where(eq(reports.id, reportId)),
    );
    expect(await readVerify("not-a-valid-token")).toBeNull();
  });

  it("whatsappLink formats +91 number and encodes the secure report link", () => {
    const link = whatsappLink(
      "+91 9876543210",
      `Your report: https://app.labsarthi.in/r/${token}`,
    );
    expect(new URL(link).pathname).toBe("/919876543210");
    expect(new URL(link).searchParams.get("text")).toContain(`/r/${token}`);
    expect(() => whatsappLink("5876543210", "Report")).toThrow();
  });

  it("verification keeps approved demographics when the patient master changes", async () => {
    await withLab(labId, (tx) =>
      tx
        .update(patients)
        .set({ name: "Changed Patient", ageDays: 999, gender: "F" })
        .where(eq(patients.id, patientId)),
    );
    expect(await readVerify(token)).toMatchObject({
      patientInitials: "र. क.",
      ageDays: 10950,
      gender: "M",
    });
  });

  it("uses the frozen lab accent in the report header and rejects CSS injection", async () => {
    const html = await renderReportHtml(snapshot, token);
    expect(html.includes("--report-accent:#176b86")).toBe(true);
    expect(html.includes("color:var(--report-accent)")).toBe(true);
    const unsafe = {
      ...snapshot,
      settings: { ...snapshot.settings, accent: "#123456;display:none" },
    };
    await expect(renderReportHtml(unsafe, token)).rejects.toThrow();
  });

  it.each(["modern", "classic", "classic-legacy", "letterhead"] as const)(
    "renders %s template with embedded fonts, QR, barcode and escaped patient data",
    async (template) => {
      const malicious = {
        ...snapshot,
        settings: {
          ...snapshot.settings,
          print: { ...snapshot.settings.print, template },
        },
        patient: { ...snapshot.patient, name: "<script>alert(1)</script>" },
      };
      const html = await renderReportHtml(malicious, token);
      expect(html.includes(`data-template="${template}"`)).toBe(true);
      expect(html.includes("Noto Sans Devanagari")).toBe(true);
      expect(html.includes("base64,")).toBe(true);
      expect(html.includes("&lt;script&gt;")).toBe(true);
      expect(html.includes("<script>")).toBe(false);
      expect(html.includes("Results require clinical correlation.")).toBe(true);
      expect(html.toLowerCase()).toContain("end of report");
    },
  );

  it("rejects external images and paths outside authorized lab uploads", async () => {
    for (const letterhead of ["https://127.0.0.1/private", "../../.env"]) {
      const unsafe = {
        ...snapshot,
        settings: {
          ...snapshot.settings,
          print: { ...snapshot.settings.print, letterhead },
        },
      };
      await expect(renderReportHtml(unsafe, token)).rejects.toThrow();
    }
  });

  it("embeds a validated relative upload from the same lab without an external URL", async () => {
    const filename = `${randomUUID()}.png`;
    const directory = resolve(root, "uploads", labId);
    await mkdir(directory, { recursive: true });
    await writeFile(
      resolve(directory, filename),
      await QRCode.toBuffer("Lab Sarthi fixture", { width: 64 }),
    );
    const local = {
      ...snapshot,
      settings: {
        ...snapshot.settings,
        print: {
          ...snapshot.settings.print,
          letterhead: `uploads/${labId}/${filename}`,
        },
      },
    };
    expect(
      (await renderReportHtml(local, token)).includes(
        'class="letterhead" src="data:image/png;base64,',
      ),
    ).toBe(true);
    const foreign = {
      ...snapshot,
      lab: { ...snapshot.lab, id: randomUUID() },
      settings: local.settings,
    };
    await expect(renderReportHtml(foreign, token)).rejects.toThrow();
  });

  it("download never reads a database path outside the canonical report directory", async () => {
    await withLab(labId, (tx) =>
      tx
        .update(reports)
        .set({ pdfPath: resolve(root, "outside.pdf") })
        .where(eq(reports.id, reportId)),
    );
    expect(await getReportDownload(token)).toBeNull();
    await withLab(labId, (tx) =>
      tx
        .update(reports)
        .set({ pdfPath: resolve(root, "reports", labId, `${reportId}.pdf`) })
        .where(eq(reports.id, reportId)),
    );
  });

  it("pdf renders Devanagari name in its text layer", async () => {
    const launch = vi.spyOn(chromium, "launch");
    vi.stubEnv("CHROMIUM_NO_SANDBOX", undefined);
    const file = await renderReportPdf(labId, reportId);
    expect(launch).toHaveBeenCalledWith(
      expect.objectContaining({
        chromiumSandbox: false,
        args: expect.arrayContaining(["--no-sandbox"]),
      }),
    );
    launch.mockRestore();
    vi.unstubAllEnvs();
    expect(file).toBe(resolve(root, "reports", labId, `${reportId}.pdf`));
    const bytes = await readFile(file);
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
    const parser = new PDFParse({ data: new Uint8Array(bytes) });
    try {
      const result = await parser.getText();
      expect(result.text.normalize("NFC")).toContain("राम कुमार");
      expect(result.text).toContain("17.9");
      expect(result.text).toContain("Dr Pathologist");
      expect(await getReportDownload(token)).toMatchObject({
        path: file,
        filename: "LAB-26-27-000001.pdf",
      });
      if (process.env.KEEP_REPORT_QA === "true") {
        const preview = await parser.getScreenshot({ scale: 1 });
        for (const page of preview.pages)
          await writeFile(
            resolve(root, `page-${page.pageNumber}.png`),
            page.data,
          );
        console.log(`Report QA: ${root}`);
      }
    } finally {
      await parser.destroy();
    }
  });

  it("missing pdf file is regenerated on download", async () => {
    const file = resolve(root, "reports", labId, `${reportId}.pdf`);
    await rm(file, { force: true });
    expect(await getReportDownload(token)).toMatchObject({ path: file });
    expect((await readFile(file)).subarray(0, 5).toString()).toBe("%PDF-");
    expect(await readVerify(token)).not.toBeNull();
  });
});
