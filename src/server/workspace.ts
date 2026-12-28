import { currentPatientAge } from "../lib/patient-age";
import { getMonthlyPricing } from "./wallet/pricing";
import {
  and,
  asc,
  desc,
  eq,
  gte,
  sql,
  ilike,
  or,
  inArray,
  ne,
  getTableColumns,
} from "drizzle-orm";
import {
  auditLog,
  cases,
  doctors,
  invoiceItems,
  invoices,
  labSettings,
  patients,
  payments,
  reports,
  samples,
  signatories,
  tests,
  wallets,
} from "./db/schema";
import { withLab } from "./db/tenant";
import { authorizeLab } from "./billing/context";
import { labGrants, type Permission } from "./auth/permissions";
import { PublicError } from "./http-error";
const permissions: Record<string, Permission> = {
  overview: "patients.view",
  workflow: "workflow.manage",
  samples: "samples.collect",
  "reports/entry": "test-results.enter",
  "reports/review": "reviews.approve",
  reports: "reports.view",
  patients: "patients.view",
  doctors: "doctors.manage",
  billing: "invoices.manage",
};
export async function getWorkspace(
  labId: string,
  userId: string,
  section: string,
  filters: Record<string, string | undefined> = {},
) {
  if (!permissions[section]) throw new PublicError("Page not found", 404);
  return withLab(labId, async (tx) => {
    const { user, lab } = await authorizeLab(
      tx,
      labId,
      userId,
      permissions[section],
    );
    const permissionSet = await labGrants(tx, user);
    const pageNumber = (n?: string) =>
      Math.max(1, Math.min(10000000, Number.parseInt(n ?? "1", 10) || 1));
    const page = pageNumber(filters.page),
      offset = (page - 1) * 25;
    const q = (filters.q ?? "").trim().slice(0, 120),
      pattern = "%" + q.replace(/[\\%_]/g, "\\$&") + "%";
    const historyId =
      section === "patients" &&
      /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(filters.history ?? "")
        ? filters.history
        : undefined;
    const historyPage = pageNumber(filters.hp);
    const people = section === "patients" || section === "doctors";
    const patientFilter = q
      ? or(
          ilike(patients.name, pattern),
          ilike(patients.phone, pattern),
          ilike(patients.email, pattern),
          sql`exists(select 1 from invoices i where i.patient_id=${patients.id} and (i.number ilike ${pattern} or i.visit_number::text=${q}))`,
        )
      : undefined;
    const patientPage =
      section === "patients"
        ? await tx
            .select({
              ...getTableColumns(patients),
              visitCount: sql<number>`(select count(*)::int from cases c where c.patient_id=${patients.id})`,
            })
            .from(patients)
            .where(patientFilter)
            .orderBy(desc(patients.createdAt), patients.id)
            .limit(26)
            .offset(offset)
        : [];
    const doctorPage =
      section === "doctors"
        ? await tx
            .select()
            .from(doctors)
            .where(
              q
                ? or(
                    ilike(doctors.name, pattern),
                    ilike(doctors.phone, pattern),
                    ilike(doctors.email, pattern),
                    sql`exists(select 1 from invoices i where i.doctor_id=${doctors.id} and (i.number ilike ${pattern} or i.visit_number::text=${q}))`,
                  )
                : undefined,
            )
            .orderBy(doctors.name, doctors.id)
            .limit(26)
            .offset(offset)
        : [];
    const hasReport = sql`exists(select 1 from reports r where r.case_id=${cases.id} and r.pdf_path is not null and (not r.superseded or r.revoked))`;
    const stage =
      section === "reports/entry"
        ? "results_entry"
        : section === "reports/review"
          ? "pathologist_review"
          : filters.stage;
    const visitFilter = and(
      historyId ? eq(cases.patientId, historyId) : undefined,
      !people && stage && stage !== "all" ? eq(cases.stage, stage) : undefined,
      !people && filters.priority && filters.priority !== "all"
        ? eq(cases.priority, filters.priority)
        : undefined,
      section === "reports" ? hasReport : undefined,
      !people && q
        ? or(
            ilike(patients.name, pattern),
            ilike(patients.phone, pattern),
            ilike(invoices.number, pattern),
            sql`cast(${invoices.visitNumber} as text) = ${q}`,
            sql`${cases.patientSnapshot}->>'name' ilike ${pattern}`,
            sql`${cases.patientSnapshot}->>'phone' ilike ${pattern}`,
            sql`exists(select 1 from invoice_items it where it.invoice_id=${cases.invoiceId} and it.name ilike ${pattern})`,
            section === "samples"
              ? ilike(samples.accession, pattern)
              : undefined,
          )
        : undefined,
    );
    const sampleStatus = filters.sampleStatus ?? "pending";
    const samplePage =
      section === "samples"
        ? await tx
            .select({ sample: samples, caseRow: cases })
            .from(samples)
            .innerJoin(cases, eq(cases.id, samples.caseId))
            .innerJoin(patients, eq(patients.id, cases.patientId))
            .innerJoin(invoices, eq(invoices.id, cases.invoiceId))
            .where(
              and(
                visitFilter,
                ne(cases.stage, "cancelled"),
                sampleStatus === "all"
                  ? undefined
                  : eq(samples.status, sampleStatus),
              ),
            )
            .orderBy(asc(samples.createdAt), samples.id)
            .limit(26)
            .offset(offset)
        : [];
    const casePage =
      section === "samples"
        ? [
            ...new Map(
              samplePage.slice(0, 25).map((r) => [r.caseRow.id, r.caseRow]),
            ).values(),
          ]
        : people && !historyId
          ? []
          : (
              await tx
                .select({ c: cases })
                .from(cases)
                .innerJoin(patients, eq(patients.id, cases.patientId))
                .innerJoin(invoices, eq(invoices.id, cases.invoiceId))
                .where(visitFilter)
                .orderBy(desc(cases.createdAt), cases.id)
                .limit(section === "overview" ? 6 : 26)
                .offset(historyId ? (historyPage - 1) * 25 : offset)
            ).map((r) => r.c);
    const hasNext =
      (section === "patients"
        ? patientPage
        : section === "doctors"
          ? doctorPage
          : section === "samples"
            ? samplePage
            : casePage
      ).length > 25;
    const caseRows = casePage.slice(0, 25),
      caseIds = caseRows.map((c) => c.id),
      invoiceIds = caseRows.map((c) => c.invoiceId);
    const patientRows = caseIds.length
      ? await tx
          .select()
          .from(patients)
          .where(
            inArray(
              patients.id,
              caseRows.map((c) => c.patientId),
            ),
          )
      : [];
    const invoiceRows = caseIds.length
      ? await tx.select().from(invoices).where(inArray(invoices.id, invoiceIds))
      : [];
    const itemRows = caseIds.length
      ? await tx
          .select()
          .from(invoiceItems)
          .where(inArray(invoiceItems.invoiceId, invoiceIds))
      : [];
    const sampleRows =
      section === "samples"
        ? samplePage.slice(0, 25).map((r) => r.sample)
        : caseIds.length
          ? await tx
              .select()
              .from(samples)
              .where(inArray(samples.caseId, caseIds))
          : [];
    const reportRows =
      caseIds.length && permissionSet.includes("reports.view")
        ? await tx
            .selectDistinctOn([reports.caseId], {
              id: reports.id,
              caseId: reports.caseId,
              token: reports.token,
              revoked: reports.revoked,
              approvedAt: reports.approvedAt,
              pdfPath: reports.pdfPath,
            })
            .from(reports)
            .where(
              and(
                inArray(reports.caseId, caseIds),
                or(eq(reports.superseded, false), eq(reports.revoked, true)),
              ),
            )
            .orderBy(
              reports.caseId,
              asc(reports.superseded),
              desc(reports.approvedAt),
              reports.id,
            )
        : [];
    const visits = caseRows.map((c) => {
      const p = patientRows.find((p) => p.id === c.patientId);
      const i = invoiceRows.find((i) => i.id === c.invoiceId);
      if (!p || !i) throw new Error("Inconsistent visit");
      const snapshot = c.patientSnapshot;
      const r = reportRows.find((r) => r.caseId === c.id);
      return {
        id: c.id,
        invoiceId: i.id,
        invoiceNumber: i.number,
        patientId: p.id,
        patientName: typeof snapshot.name === "string" ? snapshot.name : p.name,
        phone: typeof snapshot.phone === "string" ? snapshot.phone : p.phone,
        ageDays:
          typeof snapshot.ageDays === "number" ? snapshot.ageDays : p.ageDays,
        gender:
          typeof snapshot.gender === "string" ? snapshot.gender : p.gender,
        stage: c.stage,
        priority: c.priority,
        reviewNote: c.reviewNote,
        createdAt: c.createdAt,
        totalPaise: i.totalPaise,
        paidPaise: i.paidPaise,
        duePaise: i.duePaise,
        status: i.status,
        tests: itemRows
          .filter((item) => item.invoiceId === i.id && !item.cancelled)
          .map((item) => item.name),
        samples: sampleRows.filter((s) => s.caseId === c.id),
        report:
          permissionSet.includes("reports.view") && r?.pdfPath
            ? {
                id: r.id,
                token: r.revoked ? "" : r.token,
                revoked: r.revoked,
                approvedAt: r.approvedAt,
              }
            : null,
      };
    });
    const overview = section === "overview";
    const counts = overview
      ? await tx
          .select({ stage: cases.stage, count: sql<number>`count(*)::int` })
          .from(cases)
          .groupBy(cases.stage)
      : [];
    const date = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
    }).format(new Date());
    const dayStart = new Date(`${date}T00:00:00+05:30`);
    const today = overview
      ? await tx
          .select({ stage: cases.stage, count: sql<number>`count(*)::int` })
          .from(cases)
          .where(gte(cases.createdAt, dayStart))
          .groupBy(cases.stage)
      : [];
    const [settings] = overview
      ? await tx.select().from(labSettings).limit(1)
      : [];
    const testRows =
      section === "billing" || section === "workflow"
        ? await tx
            .select()
            .from(tests)
            .where(eq(tests.active, true))
            .orderBy(tests.name)
            .limit(30)
        : [];
    const signatureRows = overview
      ? await tx.select({ id: signatories.id }).from(signatories).limit(1)
      : [];
    const [wallet] = permissionSet.includes("wallet.view")
      ? await tx.select().from(wallets).where(eq(wallets.ownerId, labId))
      : [];
    const todayPayments =
      section === "billing"
        ? await tx
            .select({
              mode: payments.mode,
              amountPaise: sql<string>`sum(${payments.amountPaise})::text`,
            })
            .from(payments)
            .where(gte(payments.createdAt, dayStart))
            .groupBy(payments.mode)
        : [];
    const currentRate = wallet
      ? BigInt((await getMonthlyPricing(tx, labId)).current.ratePaise)
      : 0n;
    return {
      visits,
      page,
      hasNext,
      historyPage,
      historyNext: casePage.length > 25,
      filters,
      patients: patientPage
        .slice(0, 25)
        .map((p) => ({ ...p, ageDays: currentPatientAge(p) })),
      doctors: doctorPage.slice(0, 25),
      tests: testRows
        .filter((t) => t.active)
        .map((t) => ({
          id: t.id,
          name: t.name,
          code: t.code,
          pricePaise: t.pricePaise,
          sampleType: t.sampleType,
        })),
      counts: Object.fromEntries(counts.map((c) => [c.stage, c.count])),
      today: Object.fromEntries(today.map((c) => [c.stage, c.count])),
      todayPayments: todayPayments.map((p) => ({
        mode: p.mode,
        amountPaise: p.amountPaise,
      })),
      permissions: permissionSet,
      wallet: wallet
        ? {
            balancePaise: wallet.balancePaise,
            lowBalancePaise:
              lab.lowBalancePaise > currentRate
                ? lab.lowBalancePaise
                : currentRate,
          }
        : null,
      setup: {
        labInfo: !!settings?.address && !!settings.phone,
        letterhead:
          !!settings?.print.letterhead || settings?.print.header === true,
        signatures: signatureRows.length > 0,
        prices:
          overview &&
          !!(
            await tx
              .select({ id: tests.id })
              .from(tests)
              .where(sql`${tests.pricePaise}>0`)
              .limit(1)
          )[0],
        firstPatient:
          overview &&
          !!(await tx.select({ id: patients.id }).from(patients).limit(1))[0],
      },
    };
  });
}
export async function setCasePriority(
  labId: string,
  caseId: string,
  priority: string,
  userId: string,
) {
  if (!["routine", "urgent"].includes(priority))
    throw new PublicError("Choose routine or urgent");
  return withLab(labId, async (tx) => {
    await authorizeLab(tx, labId, userId, "workflow.manage");
    const [c] = await tx
      .update(cases)
      .set({ priority })
      .where(eq(cases.id, caseId))
      .returning();
    if (!c) throw new PublicError("Case not found", 404);
    await tx.insert(auditLog).values({
      labId,
      userId,
      action: "case.priority",
      entityId: caseId,
      details: { priority },
    });
    return c;
  });
}
export async function markDelivered(
  labId: string,
  caseId: string,
  userId: string,
) {
  return withLab(labId, async (tx) => {
    await authorizeLab(tx, labId, userId, "reports.send");
    const [c] = await tx
      .select()
      .from(cases)
      .where(eq(cases.id, caseId))
      .for("update");
    const [r] = await tx
      .select()
      .from(reports)
      .where(
        and(
          eq(reports.caseId, caseId),
          eq(reports.revoked, false),
          eq(reports.superseded, false),
        ),
      );
    if (!c || !r?.pdfPath || !["report_ready", "delivered"].includes(c.stage))
      throw new PublicError("The report must be ready before delivery");
    if (c.stage === "delivered") return c;
    const [updated] = await tx
      .update(cases)
      .set({ stage: "delivered" })
      .where(eq(cases.id, caseId))
      .returning();
    await tx
      .insert(auditLog)
      .values({ labId, userId, action: "report.delivered", entityId: r.id });
    return updated;
  });
}
export async function revokeReport(
  labId: string,
  reportId: string,
  userId: string,
) {
  return withLab(labId, async (tx) => {
    await authorizeLab(tx, labId, userId, "reports.send");
    const [existing] = await tx
      .select()
      .from(reports)
      .where(eq(reports.id, reportId));
    if (!existing) throw new PublicError("Report not found", 404);
    // Approval and revocation serialize on the same case before touching report rows.
    await tx
      .select({ id: cases.id })
      .from(cases)
      .where(eq(cases.id, existing.caseId))
      .for("update");
    const [current] = await tx
      .select()
      .from(reports)
      .where(eq(reports.id, reportId));
    if (current.revoked || current.superseded) return { ok: true };
    const [r] = await tx
      .update(reports)
      .set({ revoked: true, superseded: true })
      .where(eq(reports.id, reportId))
      .returning();
    if (!r) throw new PublicError("Report not found", 404);
    await tx
      .update(cases)
      .set({ stage: "pathologist_review" })
      .where(eq(cases.id, r.caseId));
    await tx
      .insert(auditLog)
      .values({ labId, userId, action: "report.revoked", entityId: reportId });
    return { ok: true };
  });
}
