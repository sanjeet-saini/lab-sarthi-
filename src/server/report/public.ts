import { stat } from "node:fs/promises";
import { resolve } from "node:path";
import { and, eq } from "drizzle-orm";
import { cases, invoices, reports } from "../db/schema";
import { withPlatform } from "../db/tenant";
import type { ReportSnapshot } from "../results/review";
import { reportDataRoot } from "./render";
import { renderReportPdf } from "./pdf";

async function approvedReport(token: string) {
  if (!/^[A-Za-z0-9_-]{22}$/.test(token)) return null;
  return withPlatform(async (tx) => {
    const [report] = await tx
      .select()
      .from(reports)
      .where(
        and(
          eq(reports.token, token),
          eq(reports.revoked, false),
          eq(reports.superseded, false),
        ),
      )
      .limit(1);
    if (!report?.pdfPath) return null;
    const [caseRow] = await tx
      .select()
      .from(cases)
      .where(eq(cases.id, report.caseId))
      .limit(1);
    if (!caseRow || !["report_ready", "delivered"].includes(caseRow.stage))
      return null;
    const [invoice] = await tx
      .select()
      .from(invoices)
      .where(eq(invoices.id, caseRow.invoiceId))
      .limit(1);
    if (!invoice || invoice.status === "cancelled") return null;
    const snapshot = report.snapshot as unknown as ReportSnapshot;
    if (
      !snapshot.lab?.name ||
      !snapshot.patient?.name ||
      !Array.isArray(snapshot.tests)
    )
      return null;
    return { report, snapshot };
  });
}

export async function readVerify(token: string) {
  const data = await approvedReport(token);
  if (!data) return null;
  const { snapshot, report } = data;
  const patientInitials = snapshot.patient.name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => `${Array.from(part)[0].toLocaleUpperCase()}.`)
    .join(" ");
  return {
    ...(snapshot.summary && snapshot.settings.print.includeSummary!==false ? {summary:snapshot.summary} : {}),
    labName: snapshot.lab.name,
    patientInitials,
    ageDays: snapshot.patient.ageDays,
    gender: snapshot.patient.gender,
    testNames: snapshot.tests.map((test) => test.name),
    approvedAt: report.approvedAt.toISOString(),
    status: "Genuine" as const,
  };
}
export const getPublicReport = readVerify;

export async function getReportDownload(
  token: string,
): Promise<{ path: string; filename: string } | null> {
  const data = await approvedReport(token);
  if (!data) return null;
  const file = resolve(
    reportDataRoot(),
    "reports",
    data.report.labId,
    `${data.report.id}.pdf`,
  );
  if (resolve(data.report.pdfPath!) !== file) return null;
  try {
    if (!(await stat(file)).isFile()) return null;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    await renderReportPdf(data.report.labId, data.report.id);
  }
  // A concurrent revocation must also invalidate a regenerated download.
  if (!(await approvedReport(token))) return null;
  const number = data.snapshot.invoice.number
    .replace(/[^a-z\d-]/gi, "-")
    .slice(0, 100);
  return { path: file, filename: `${number || "report"}.pdf` };
}
