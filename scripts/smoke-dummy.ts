/** Service smoke runner. No HTTP login, browser navigation, email or production
 * fixture lookup. PDF generation uses the application's normal PDF service
 * (which requires its configured headless Chromium renderer).
 * Usage: DATABASE_URL=... npx tsx scripts/smoke-dummy.ts [--keep]
 */
import { randomUUID } from "node:crypto";
import { readFile, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { and, eq, inArray, sql } from "drizzle-orm";
import * as s from "../src/server/db/schema";
import { withLab, withPlatform } from "../src/server/db/tenant";
import { seedLabTests } from "../src/server/catalog/seed";
import { saveTest } from "../src/server/catalog/service";
import { saveDoctor, savePatient } from "../src/server/records";
import { registerCase } from "../src/server/billing/register";
import { collectSample, getEntryData, saveResults } from "../src/server/results/entry";
import { approveCase } from "../src/server/results/review";
import { getReportDownload, readVerify } from "../src/server/report/public";
import { reportDataRoot } from "../src/server/report/render";
import { reportMonth } from "../src/lib/pricing";

export type SmokeCheck = { check: string; status: "PASS" | "FAIL" };
export type SmokeIds = { labId: string; slug: string; ownerId: string; approverId: string; patientId?: string; doctorId?: string; caseId?: string; invoiceId?: string; reportId?: string };
export class SmokeFailure extends Error {
  constructor(public checks: SmokeCheck[], public ids: SmokeIds, options: ErrorOptions) {
    super("Dummy smoke flow failed; see checks", options);
  }
}
function verify(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

/** Cleanup accepts only this invocation's identity, never a name search or prefix deletion. */
export async function cleanupDummySmoke(ids: SmokeIds) {
  verify(/^[a-f\d-]{36}$/i.test(ids.labId) && /^zz-dummy-smoke-\d+$/.test(ids.slug), "Invalid smoke identity");
  const cleaned = await withPlatform(async tx => {
    const [lab] = await tx.select().from(s.labs).where(eq(s.labs.id, ids.labId)).for("update");
    if (!lab) return false;
    verify(lab.slug === ids.slug && lab.name === "ZZ Dummy Smoke Lab", "Refusing cleanup of an unowned lab");
    const members = await tx.select({ id: s.users.id }).from(s.users).where(eq(s.users.labId, ids.labId));
    verify(members.every(u => [ids.ownerId, ids.approverId].includes(u.id)), "Unexpected lab member; preserving smoke lab");
    await tx.execute(sql`select cleanup_dummy_smoke_history(${ids.labId}::uuid, ${ids.slug}, ${ids.ownerId}::uuid, ${ids.approverId}::uuid)`);
    // Reverse FK order, with an explicit tenant predicate on every deletion.
    for (const table of [s.reports, s.results, s.samples, s.payments, s.cases, s.invoiceItems,
      s.invoices, s.parameterRanges, s.testParameters, s.tests, s.testCategories, s.patients,
      s.doctors, s.signatories, s.wallets, s.notifications,
      s.deleteRequests, s.rolePermissions, s.pricingSlabs, s.counters, s.trialReminders,
      s.trialClaims, s.labSettings]) {
      await tx.delete(table).where(eq(table.labId, ids.labId));
    }
    const memberIds = members.map(u => u.id);
    if (memberIds.length) {
      for (const table of [s.sessions, s.loginCodes, s.invitations])
        await tx.delete(table).where(inArray(table.userId, memberIds));
    }
    await tx.delete(s.users).where(and(eq(s.users.labId, ids.labId), inArray(s.users.id, [ids.ownerId, ids.approverId])));
    await tx.delete(s.labs).where(and(eq(s.labs.id, ids.labId), eq(s.labs.slug, ids.slug)));
    return true;
  });
  // UUID and fixed root above guarantee that this is only our report directory.
  if (cleaned) await rm(resolve(reportDataRoot(), "reports", ids.labId), { recursive: true, force: true });
}

export async function runDummySmoke(options: { keep?: boolean } = {}) {
  const ids: SmokeIds = { labId: randomUUID(), slug: `zz-dummy-smoke-${Date.now()}`, ownerId: randomUUID(), approverId: randomUUID() };
  const checks: SmokeCheck[] = [];
  let current = "Create trial lab, owner, second approver and credit";
  const pass = () => checks.push({ check: current, status: "PASS" });
  let failure: unknown;
  try {
    const now = new Date();
    await withPlatform(async tx => {
      await tx.insert(s.labs).values({ id: ids.labId, slug: ids.slug, name: "ZZ Dummy Smoke Lab", status: "trial", trialStartedAt: now, trialEndsAt: new Date(now.getTime() + 7 * 86400000) });
      // NULL password hashes are unusable. No invitation or sign-in code is sent.
      await tx.insert(s.users).values([
        { id: ids.ownerId, labId: ids.labId, labRole: "owner", name: "ZZ Dummy Owner", email: `${ids.ownerId}@smoke.invalid`, passwordHash: null },
        { id: ids.approverId, labId: ids.labId, labRole: "pathologist", name: "ZZ Dummy Approver", email: `${ids.approverId}@smoke.invalid`, passwordHash: null },
      ]);
      await tx.insert(s.labSettings).values({ labId: ids.labId, rangesAcknowledged: true, print: { qr: true } });
      await tx.insert(s.signatories).values({ labId: ids.labId, userId: ids.approverId, name: "ZZ Dummy Approver", qualification: "SMOKE TEST ONLY" });
      const [wallet] = await tx.insert(s.wallets).values({ labId: ids.labId, ownerId: ids.labId, ownerType: "lab", balancePaise: 10000n, trialCreditRemainingPaise: 10000n }).returning();
      await tx.insert(s.walletLedger).values({ labId: ids.labId, walletId: wallet.id, userId: ids.ownerId, type: "trial_credit", amountPaise: 10000n, trialAmountPaise: 10000n, reason: "Dummy smoke trial credit", ref: `trial:${ids.labId}` });
      await seedLabTests(tx, ids.labId);
    });
    pass();
    current = "Register patient and referring doctor; book CBC + Lipid Profile";
    const patient = await savePatient(ids.labId, { name: "ZZ Dummy Patient", salutation: "Mr", gender: "M", ageDays: 10950 }, ids.ownerId);
    ids.patientId = patient.id;
    const doctor = await saveDoctor(ids.labId, { name: "ZZ Dummy Referring Doctor", qualification: "SMOKE TEST ONLY" }, ids.ownerId);
    ids.doctorId = doctor.id;
    const selected = await withLab(ids.labId, tx => tx.select().from(s.tests).where(inArray(s.tests.code, ["CBC", "LIPID"])));
    verify(selected.length === 2, "Required catalogue tests missing");
    // Master catalogue prices intentionally start at zero. Give only these two
    // dummy lab tests explicit charges so this flow exercises paid-case billing.
    for (const test of selected) { await saveTest(ids.labId, { ...test, pricePaise: 10000n }, ids.ownerId); test.pricePaise = 10000n; }
    const bill = await registerCase(ids.labId, { idempotencyKey: randomUUID(), patient: { id: patient.id, salutation: "Mr", name: patient.name, gender: "M", age: { y: 30, m: 0, d: 0 } }, doctorId: doctor.id, testIds: selected.map(t => t.id), payment: { mode: "cash", receivedPaise: selected.reduce((sum, t) => sum + t.pricePaise, 0n) } }, ids.ownerId);
    ids.caseId = bill.caseId; ids.invoiceId = bill.invoiceId;
    pass();
    current = "Collect samples and submit all results";
    const samples = await withLab(ids.labId, tx => tx.select().from(s.samples).where(eq(s.samples.caseId, bill.caseId)));
    verify(samples.length > 0, "Samples missing");
    for (const sample of samples) await collectSample(ids.labId, sample.id, ids.ownerId);
    const entry = await getEntryData(ids.labId, bill.caseId, ids.ownerId);
    const values = entry.items.flatMap(item => entry.parameters.filter(p => p.testId === item.testId).map(p => ({ itemId: item.id, parameterId: p.id, value: p.kind === "numeric" ? String(Math.max(1, Number(p.possibleMin))) : "Dummy smoke value" })));
    verify(values.length > 0, "No result parameters");
    await saveResults(ids.labId, bill.caseId, values, true, ids.ownerId);
    pass();
    current = "Approve with second user and generate non-empty PDF";
    const report = await approveCase(ids.labId, bill.caseId, ids.approverId);
    ids.reportId = report.id;
    verify(report.approvedBy === ids.approverId && report.pdfPath, "Approval/PDF missing");
    const bytes = await readFile(report.pdfPath);
    verify(bytes.length > 100 && bytes.subarray(0, 5).toString() === "%PDF-", "Invalid PDF");
    pass();
    current = "Resolve public report and QR verification token";
    const verified = await readVerify(report.token);
    const download = await getReportDownload(report.token);
    verify(verified?.status === "Genuine" && verified.labName === "ZZ Dummy Smoke Lab" && verified.testNames.length === 2 && selected.every(test=>verified.testNames.includes(test.name)) && download?.path === report.pdfPath, "Public token does not resolve to this dummy report");
    const publicUrl = new URL(`/r/${report.token}`, process.env.APP_URL || "https://app.labsarthi.in");
    const { GET } = await import("../src/app/r/[token]/pdf/route");
    const response = await GET(new Request(`${publicUrl.href}/pdf`), { params: Promise.resolve({ token: report.token }) });
    verify(response.status === 200 && response.headers.get("content-type") === "application/pdf" && Buffer.from(await response.arrayBuffer()).subarray(0,5).toString() === "%PDF-", "Public PDF handler does not resolve");
    const { renderReportHtml } = await import("../src/server/report/render");
    const html = await renderReportHtml(report.snapshot as unknown as import("../src/server/results/review").ReportSnapshot, report.token);
    verify(html.includes("data:image/png;base64,"), "QR image missing");
    pass();
    current = "Exactly one Starter report debit of 100 paise and correct ledger";
    await withLab(ids.labId, async tx => {
      const [wallet] = await tx.select().from(s.wallets).where(eq(s.wallets.labId, ids.labId));
      const ledger = await tx.select().from(s.walletLedger).where(eq(s.walletLedger.labId, ids.labId));
      const [invoice] = await tx.select().from(s.invoices).where(eq(s.invoices.id, bill.invoiceId));
      const [counter] = await tx.select().from(s.counters).where(eq(s.counters.key, `report-month:${invoice.pricingMonth}`));
      verify(wallet.balancePaise === 9900n && wallet.trialCreditRemainingPaise === 9900n, "Wrong wallet balance");
      verify(ledger.length === 2 && ledger.reduce((sum, row) => sum + row.amountPaise, 0n) === wallet.balancePaise, "Ledger does not reconcile");
      const debit = ledger.find(row => row.type === "debit");
      const credit = ledger.find(row => row.type === "trial_credit");
      verify(credit?.amountPaise === 10000n && credit.trialAmountPaise === 10000n && credit.gstPaise === 0n && credit.ref === `trial:${ids.labId}`, "Wrong trial credit");
      verify(debit?.amountPaise === -100n && debit.gstPaise === 0n && debit.walletId === wallet.id && debit.userId === ids.ownerId && debit.reportRatePaise === 100n && debit.trialAmountPaise === 100n && debit.reportNumber === 1 && debit.pricingMonth === reportMonth(invoice.createdAt) && debit.ref === `${bill.invoiceId}:charge:initial`, "Wrong report debit");
      verify(invoice.reportChargePaise === 100n && invoice.reportNumber === 1 && counter?.value === 1, "Wrong report count or invoice charge");
    });
    pass();
  } catch (error) {
    checks.push({ check: current, status: "FAIL" }); failure = error;
  } finally {
    if (!options.keep) {
      try { await cleanupDummySmoke(ids); checks.push({ check: "Remove this invocation's lab and files", status: "PASS" }); }
      catch (error) { checks.push({ check: "Remove this invocation's lab and files", status: "FAIL" }); failure ??= error; }
    }
  }
  if (failure) throw new SmokeFailure(checks, ids, { cause: failure });
  return { ids, checks };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (!process.env.DATABASE_URL) { console.error("FAIL: DATABASE_URL is required"); process.exitCode = 1; }
  else {
    const keep = process.argv.includes("--keep");
    try {
      const result = await runDummySmoke({ keep }); console.table(result.checks);
      if (keep) console.log("Kept dummy IDs:", result.ids);
    } catch (error) {
      // Do not log SQL, connection strings, tokens or nested driver errors.
      if (error instanceof SmokeFailure) { console.table(error.checks); if (keep || error.checks.some(c => c.status === "FAIL" && c.check.startsWith("Remove"))) console.log("Dummy IDs for review:", error.ids); }
      else console.error("FAIL: Could not initialize the dummy flow");
      process.exitCode = 1;
    }
  }
}
