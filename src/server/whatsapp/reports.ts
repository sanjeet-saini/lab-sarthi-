import { and, eq, desc, ne, inArray } from "drizzle-orm";
import {
  labs,
  cases,
  invoices,
  reports,
  doctors,
  patients,
  waAccounts,
  waJobs,
} from "../db/schema";
import { type Tx } from "../db/tenant";
import { normalizeIndianMobile } from "@/lib/phone";
import { waEnglish, waHindi, renderWa } from "@/lib/wa-messages";
import { PublicError } from "../http-error";
import { marketingConfig } from "@/lib/marketing-config";
export async function waAccount(tx: Tx, labId: string) {
  const [row] = await tx
    .select()
    .from(waAccounts)
    .where(eq(waAccounts.labId, labId));
  return row;
}
export async function preview(tx: Tx, labId: string, caseId: string) {
  const [r] = await tx
    .select({
      report: reports,
      patient: patients.name,
      lab: labs.name,
      patientPhone: patients.phone,
      doctorPhone: doctors.phone,
    })
    .from(reports)
    .innerJoin(cases, eq(cases.id, reports.caseId))
    .innerJoin(invoices, eq(invoices.id, cases.invoiceId))
    .innerJoin(labs, eq(labs.id, reports.labId))
    .innerJoin(patients, eq(patients.id, invoices.patientId))
    .leftJoin(doctors, eq(doctors.id, invoices.doctorId))
    .where(
      and(
        eq(reports.labId, labId),
        eq(reports.caseId, caseId),
        eq(reports.revoked, false),
        eq(reports.superseded, false),
        inArray(cases.stage, ["report_ready", "delivered"]),
        ne(invoices.status, "cancelled"),
      ),
    );
  if (!r?.report.pdfPath)
    throw new PublicError("An approved report PDF is required.", 404);
  const account = await waAccount(tx, labId),
    settings = account?.settings ?? {};
  const template = account?.templates.find(
    (t) => t.compatible && t.name + "/" + t.language === settings.template,
  );
  const qr = account?.status === "connected",
    meta = Boolean(account?.meta && template);
  const official = meta && (settings.provider === "meta" || !qr);
  const link = new URL(
    "/r/" + r.report.token,
    process.env.APP_URL || marketingConfig.appUrl,
  ).href;
  const snapshot = r.report.snapshot as {
    patient?: { name?: string };
    lab?: { name?: string };
  };
  const patient = snapshot.patient?.name || r.patient,
    lab = snapshot.lab?.name || r.lab;
  const message =
    official && template
      ? template.body.replace(
          /\{\{([123])\}\}/g,
          (_, i) => [patient, lab, link][Number(i) - 1],
        )
      : renderWa(
          settings.language === "hi"
            ? settings.hindi || waHindi
            : settings.english || waEnglish,
          patient,
          lab,
          link,
        );
  const people = [
    { role: "patient", phone: normalizeIndianMobile(r.patientPhone ?? "") },
    { role: "doctor", phone: normalizeIndianMobile(r.doctorPhone ?? "") },
  ];
  return {
    reportId: r.report.id,
    approvedAt: r.report.approvedAt,
    people,
    message,
    link,
    connected: qr || meta,
    official,
  };
}
export async function enqueue(
  tx: Tx,
  labId: string,
  caseId: string,
  roles: string[],
  override?: string,
  today = false,
) {
  const p = await preview(tx, labId, caseId);
  if (
    today &&
    p.approvedAt.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" }) !==
      new Date().toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })
  )
    throw new PublicError("Select reports approved today.");
  const body = (!p.official && override?.trim()) || p.message;
  if (override && (body.length > 3500 || !body.includes(p.link)))
    throw new PublicError("Keep the private report link in the message.");
  for (const person of p.people.filter((x) => roles.includes(x.role))) {
    const error = !person.phone
      ? "Missing or invalid Indian mobile number."
      : !p.connected
        ? "No connected sender. Use click-to-chat."
        : null;
    await tx
      .insert(waJobs)
      .values({
        labId,
        reportId: p.reportId,
        recipient: person.role,
        phone: person.phone,
        body,
        status: error ? "failed" : "pending",
        error,
      })
      .onConflictDoNothing();
  }
}
export async function autoQueue(tx: Tx, labId: string, caseId: string) {
  const settings = (await waAccount(tx, labId))?.settings;
  const roles = [
    ...(settings?.autoPatient ? ["patient"] : []),
    ...(settings?.autoDoctor ? ["doctor"] : []),
  ];
  if (roles.length) await enqueue(tx, labId, caseId, roles);
}
export async function waLog(tx: Tx, labId: string, caseId?: string) {
  const rows = await tx
    .select({
      id: waJobs.id,
      reportId: waJobs.reportId,
      caseId: reports.caseId,
      recipient: waJobs.recipient,
      phone: waJobs.phone,
      revoked: reports.revoked,
      superseded: reports.superseded,
      stage: cases.stage,
      invoice: invoices.status,
      patientPhone: patients.phone,
      doctorPhone: doctors.phone,
      body: waJobs.body,
      status: waJobs.status,
      error: waJobs.error,
      at: waJobs.updatedAt,
    })
    .from(waJobs)
    .leftJoin(reports, eq(reports.id, waJobs.reportId))
    .leftJoin(cases, eq(cases.id, reports.caseId))
    .leftJoin(invoices, eq(invoices.id, cases.invoiceId))
    .leftJoin(patients, eq(patients.id, invoices.patientId))
    .leftJoin(doctors, eq(doctors.id, invoices.doctorId))
    .where(
      and(
        eq(waJobs.labId, labId),
        caseId ? eq(reports.caseId, caseId) : undefined,
      ),
    )
    .orderBy(desc(waJobs.createdAt))
    .limit(200);
  return rows.map(
    ({
      patientPhone,
      doctorPhone,
      revoked,
      superseded,
      stage,
      invoice,
      ...row
    }) => ({
      ...row,
      canShare: Boolean(
        row.phone &&
          !revoked &&
          !superseded &&
          ["report_ready", "delivered"].includes(stage || "") &&
          invoice !== "cancelled" &&
          row.phone ===
            normalizeIndianMobile(
              (row.recipient === "patient" ? patientPhone : doctorPhone) || "",
            ),
      ),
    }),
  );
}
