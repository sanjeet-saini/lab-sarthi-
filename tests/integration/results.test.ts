import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { createTestDatabase, type TestDatabase } from "../helpers/pglite";
import {
  auditLog,
  cases,
  invoiceItems,
  labs,
  labSettings,
  parameterRanges,
  reports,
  results,
  samples,
  signatories,
  testParameters,
  tests,
  users,
  wallets,
} from "../../src/server/db/schema";
import { withLab, withPlatform } from "../../src/server/db/tenant";
import { registerCase } from "../../src/server/billing/register";
import { cancelInvoice } from "../../src/server/billing/cancel";
import { revokeReport, getWorkspace } from "../../src/server/workspace";
import { readVerify, getReportDownload } from "../../src/server/report/public";
import {
  collectSample,
  receiveSample,
  getEntryData,
  saveResults,
} from "../../src/server/results/entry";
import {
  approveCase,
  rejectCase,
  requestRevision,
  setReportRendererForTests,
} from "../../src/server/results/review";

describe("sample, result and review workflow", () => {
  let database: TestDatabase;
  beforeAll(async () => {
    database = await createTestDatabase();
    setReportRendererForTests(
      async (_labId, reportId) => `/test-reports/${reportId}.pdf`,
    );
  });
  afterAll(async () => {
    setReportRendererForTests(null);
    await database?.close();
  });

  async function fixture(requirePayment = false) {
    const labId = randomUUID(),
      ownerId = randomUUID(),
      technicianId = randomUUID(),
      pathologistId = randomUUID(),
      testId = randomUUID(),
      parameterId = randomUUID();
    await withPlatform(async (tx) => {
      await tx
        .insert(labs)
        .values({ id: labId, name: "Results Lab", perTestRatePaise: 500n });
      await tx.insert(labSettings).values({ labId, requirePayment });
      await tx.insert(users).values([
        {
          id: ownerId,
          labId,
          labRole: "owner",
          name: "Owner",
          email: `${ownerId}@example.in`,
        },
        {
          id: technicianId,
          labId,
          labRole: "technician",
          name: "Technician",
          email: `${technicianId}@example.in`,
        },
        {
          id: pathologistId,
          labId,
          labRole: "pathologist",
          name: "Dr Review",
          email: `${pathologistId}@example.in`,
        },
      ]);
      await tx
        .insert(signatories)
        .values({
          labId,
          userId: pathologistId,
          name: "Dr Review",
          qualification: "MD Pathology",
        });
      await tx
        .insert(wallets)
        .values({
          labId,
          ownerType: "lab",
          ownerId: labId,
          balancePaise: 10000n,
        });
      await tx
        .insert(tests)
        .values({
          id: testId,
          labId,
          name: "Haemoglobin",
          code: "HB",
          sampleType: "EDTA blood",
          pricePaise: 20000n,
        });
      await tx
        .insert(testParameters)
        .values({
          id: parameterId,
          labId,
          testId,
          name: "Haemoglobin",
          unit: "g/dL",
        });
      await tx.insert(parameterRanges).values([
        {
          labId,
          parameterId,
          gender: "any",
          ageMinDays: 0,
          ageMaxDays: 30,
          low: "14",
          high: "22",
          critLow: "7",
          critHigh: "25",
        },
        {
          labId,
          parameterId,
          gender: "M",
          ageMinDays: 365,
          ageMaxDays: 73000,
          low: "13",
          high: "17",
          critLow: "7",
          critHigh: "25",
        },
      ]);
    });
    const registration = await registerCase(
      labId,
      {
        idempotencyKey: randomUUID(),
        patient: {
          salutation: "Baby",
          name: "Baby Patient",
          gender: "M",
          age: { y: 0, m: 0, d: 10 },
          phone: "9876543210",
        },
        referringCentre:"Example Centre", panelName:"Example booked panel",
        testIds: [testId],
        payment: { mode: "cash", receivedPaise: requirePayment ? 0n : 20000n },
      },
      ownerId,
    );
    const [sample] = await withLab(labId, (tx) => tx.select().from(samples));
    const [item] = await withLab(labId, (tx) => tx.select().from(invoiceItems));
    return {
      labId,
      ownerId,
      technicianId,
      pathologistId,
      testId,
      parameterId,
      ...registration,
      sampleId: sample.id,
      itemId: item.id,
    };
  }

  async function collectedAndSubmitted() {
    const f = await fixture();
    await collectSample(f.labId, f.sampleId, f.technicianId);
    await saveResults(
      f.labId,
      f.caseId,
      [{ itemId: f.itemId, parameterId: f.parameterId, value: "17.5" }],
      true,
      f.technicianId,
    );
    return f;
  }

  it("requires a second approver unless the owner explicitly changes the policy",async()=>{
    const f=await fixture();
    await collectSample(f.labId,f.sampleId,f.ownerId);
    await saveResults(f.labId,f.caseId,[{itemId:f.itemId,parameterId:f.parameterId,value:"17.5"}],true,f.ownerId);
    await expect(approveCase(f.labId,f.caseId,f.ownerId)).rejects.toMatchObject({status:403});
    const {saveLabSettings,saveRolePermission}=await import("../../src/server/settings");
    await saveRolePermission(f.labId,{role:"pathologist",permission:"settings.manage",enabled:true},f.ownerId);
    await expect(saveLabSettings(f.labId,{allowSinglePersonApproval:true},f.pathologistId)).rejects.toMatchObject({status:403});
    await saveLabSettings(f.labId,{allowSinglePersonApproval:true},f.ownerId);
    expect((await approveCase(f.labId,f.caseId,f.ownerId)).approvedBy).toBe(f.ownerId);
    expect((await withLab(f.labId,tx=>tx.select().from(auditLog).where(eq(auditLog.action,"settings.single_person_approval"))))[0].details).toMatchObject({before:false,after:true});
  });
  it("freezes visit identifiers, referring centre, booked panel and confirmed receipt at approval", async()=>{
    const f=await collectedAndSubmitted();
    const first=await receiveSample(f.labId,f.sampleId,f.technicianId);
    expect((await receiveSample(f.labId,f.sampleId,f.technicianId)).receivedAt).toEqual(first.receivedAt);
    await expect(approveCase(f.labId,f.caseId,f.pathologistId,undefined,["Haemoglobin"])).rejects.toThrow(/pending/);
    const report=await approveCase(f.labId,f.caseId,f.pathologistId,undefined,["Example send-out assay"]);
    expect(report.snapshot).toMatchObject({pendingTests:["Example send-out assay"],
      lab:{customerCode:expect.any(String)}, patient:{number:expect.any(Number)},
      invoice:{visitNumber:expect.any(Number),referringCentre:"Example Centre",panelName:"Example booked panel"},
      samples:[{receivedAt:first.receivedAt!.toISOString()}],
    });
  });

  it("snapshots clinician summary changes and audits the author; disabled summaries stay hidden", async()=>{
    const f=await collectedAndSubmitted();
    const report=await approveCase(f.labId,f.caseId,f.pathologistId,{[f.itemId]:{en:"Reviewed with your clinical history."}});
    expect((await readVerify(report.token))?.summary?.blocks[0].text.en).toBe("Reviewed with your clinical history.");
    const changes=await withLab(f.labId,tx=>tx.select().from(auditLog).where(eq(auditLog.action,"report.summary_edited")));
    expect(changes).toHaveLength(1);expect(changes[0].userId).toBe(f.pathologistId);
    const g=await collectedAndSubmitted();
    await withLab(g.labId,tx=>tx.update(labSettings).set({print:{includeSummary:false}}).where(eq(labSettings.labId,g.labId)));
    const hidden=await approveCase(g.labId,g.caseId,g.pathologistId);
    expect((await readVerify(hidden.token))?.summary).toBeUndefined();
  });

  it("revoke then re-approve issues a new token; old token 404", async () => {
    const f = await collectedAndSubmitted();
    const first = await approveCase(f.labId, f.caseId, f.pathologistId);
    expect(await readVerify(first.token)).not.toBeNull();
    await revokeReport(f.labId, first.id, f.ownerId);
    expect((await getWorkspace(f.labId,f.ownerId,"reports")).visits[0].report?.revoked).toBe(true);
    expect(await readVerify(first.token)).toBeNull();
    expect(await getReportDownload(first.token)).toBeNull();
    expect(
      (await getEntryData(f.labId, f.caseId, f.pathologistId, "review"))
        .reportPrepared,
    ).toBe(false);
    const [caseRow] = await withLab(f.labId, (tx) => tx.select().from(cases));
    expect(caseRow.stage).toBe("pathologist_review");
    const second = await approveCase(f.labId, f.caseId, f.pathologistId);
    expect(second.token).not.toBe(first.token);
    expect(await readVerify(second.token)).not.toBeNull();
    expect(await readVerify(first.token)).toBeNull();
    const old = (
      await withLab(f.labId, (tx) => tx.select().from(reports))
    ).find((r) => r.id === first.id);
    expect(old).toMatchObject({
      revoked: true,
      superseded: true,
      snapshot: first.snapshot,
    });
    const workspace = await getWorkspace(f.labId, f.ownerId, "reports");
    expect(workspace.visits[0].report?.token).toBe(second.token);
    await revokeReport(f.labId, first.id, f.ownerId);
    expect(await readVerify(second.token)).not.toBeNull();
  });

  it("requires explicit confirmation and records the technician and reason for outliers", async () => {
    const f = await fixture();
    await collectSample(f.labId,f.sampleId,f.technicianId);
    await withLab(f.labId,tx=>tx.update(testParameters).set({possibleMin:"1",possibleMax:"25"}).where(eq(testParameters.id,f.parameterId)));
    const row = {itemId:f.itemId,parameterId:f.parameterId,value:"140"};
    const save = (extra:object) => saveResults(f.labId,f.caseId,[{...row,...extra}],false,f.technicianId);
    await expect(save({value:"14mm"})).rejects.toThrow(/numeric/);
    await expect(save({reason:"checked"})).rejects.toThrow(/Re-check/);
    await expect(save({confirmed:true})).rejects.toThrow(/reason/);
    await save({confirmed:true,reason:"Repeated on instrument"});
    const data = await getEntryData(f.labId,f.caseId,f.pathologistId,"review");
    expect(data.results[0].overrideReason).toBe("Repeated on instrument");
    const events = await withLab(f.labId,tx=>tx.select().from(auditLog).where(eq(auditLog.action,"results.plausibility_override")));
    expect(events).toHaveLength(1);
    expect(events[0].userId).toBe(f.technicianId);
  });

  it("collection is idempotent and advances only after samples are collected", async () => {
    const f = await fixture();
    await collectSample(f.labId, f.sampleId, f.technicianId);
    await collectSample(f.labId, f.sampleId, f.technicianId);
    const state = await withLab(f.labId, async (tx) => ({
      sample: (await tx.select().from(samples))[0],
      case: (await tx.select().from(cases))[0],
    }));
    expect(state.sample.status).toBe("collected");
    expect(state.sample.accession).toMatch(/^\d{6}-0001$/);
    expect(state.sample.collectedBy).toBe(f.technicianId);
    expect(state.case.stage).toBe("results_entry");
  });

  it("payment gate and cancellation prevent sample collection", async () => {
    const unpaid = await fixture(true);
    await expect(
      collectSample(unpaid.labId, unpaid.sampleId, unpaid.technicianId),
    ).rejects.toThrow();
    const cancelled = await fixture();
    await cancelInvoice(
      cancelled.labId,
      cancelled.invoiceId,
      "Patient withdrew",
      cancelled.ownerId,
    );
    await expect(
      collectSample(
        cancelled.labId,
        cancelled.sampleId,
        cancelled.technicianId,
      ),
    ).rejects.toThrow();
  });

  it("results require collection, select neonatal range and submit for review", async () => {
    const f = await fixture();
    const values = [
      { itemId: f.itemId, parameterId: f.parameterId, value: "17.5" },
    ];
    await expect(
      saveResults(f.labId, f.caseId, values, true, f.technicianId),
    ).rejects.toThrow();
    await collectSample(f.labId, f.sampleId, f.technicianId);
    await saveResults(f.labId, f.caseId, values, true, f.technicianId);
    const stored = await withLab(f.labId, async (tx) => ({
      result: (await tx.select().from(results))[0],
      case: (await tx.select().from(cases))[0],
    }));
    expect(stored.result.flag).toBe("N");
    expect(stored.result.reference).toContain("14");
    expect(stored.result.reference).toContain("22");
    expect(stored.case.stage).toBe("pathologist_review");
  });

  it("rejects unowned parameters, missing values and non-finite numeric values", async () => {
    const a = await fixture();
    const b = await fixture();
    await collectSample(a.labId, a.sampleId, a.technicianId);
    await expect(
      saveResults(
        a.labId,
        a.caseId,
        [{ itemId: a.itemId, parameterId: b.parameterId, value: "14" }],
        true,
        a.technicianId,
      ),
    ).rejects.toThrow();
    await expect(
      saveResults(a.labId, a.caseId, [], true, a.technicianId),
    ).rejects.toThrow();
    await expect(
      saveResults(
        a.labId,
        a.caseId,
        [{ itemId: a.itemId, parameterId: a.parameterId, value: "Infinity" }],
        true,
        a.technicianId,
      ),
    ).rejects.toThrow();
  });

  it("technician cannot approve", async () => {
    const f = await collectedAndSubmitted();
    await expect(
      approveCase(f.labId, f.caseId, f.technicianId),
    ).rejects.toThrow();
    expect(
      await withLab(f.labId, (tx) => tx.select().from(reports)),
    ).toHaveLength(0);
  });

  it("approve creates report with 22-char token and locks approved results", async () => {
    const f = await collectedAndSubmitted();
    await approveCase(f.labId, f.caseId, f.pathologistId);
    const report = (
      await withLab(f.labId, (tx) => tx.select().from(reports))
    )[0];
    expect(report.token).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(report.approvedBy).toBe(f.pathologistId);
    expect(report.pdfPath).toBe(`/test-reports/${report.id}.pdf`);
    expect(
      (report.snapshot as { settings: { accent?: string } }).settings.accent,
    ).toBe("#0d9488");
    expect(
      (await withLab(f.labId, (tx) => tx.select().from(cases)))[0].stage,
    ).toBe("report_ready");
    await expect(
      saveResults(
        f.labId,
        f.caseId,
        [{ itemId: f.itemId, parameterId: f.parameterId, value: "5" }],
        true,
        f.technicianId,
      ),
    ).rejects.toThrow();
    await expect(
      requestRevision(f.labId, f.caseId, f.pathologistId, "Change result"),
    ).rejects.toThrow();
  });

  it("failed PDF generation never marks report ready and can retry the same immutable report", async () => {
    const f = await collectedAndSubmitted();
    setReportRendererForTests(async () => {
      throw new Error("Renderer unavailable");
    });
    await expect(
      approveCase(f.labId, f.caseId, f.pathologistId),
    ).rejects.toThrow();
    const [prepared] = await withLab(f.labId, (tx) =>
      tx.select().from(reports),
    );
    expect(prepared.pdfPath).toBeNull();
    expect(
      (await getEntryData(f.labId, f.caseId, f.technicianId)).reportPrepared,
    ).toBe(true);
    expect(
      (await withLab(f.labId, (tx) => tx.select().from(cases)))[0].stage,
    ).toBe("pathologist_review");
    setReportRendererForTests(
      async (_labId, reportId) => `/test-reports/${reportId}.pdf`,
    );
    await approveCase(f.labId, f.caseId, f.pathologistId);
    const stored = await withLab(f.labId, (tx) => tx.select().from(reports));
    expect(stored).toHaveLength(1);
    expect(stored[0].token).toBe(prepared.token);
    expect(stored[0].pdfPath).not.toBeNull();
  });

  it("reject or revision requires a note and returns unapproved work to entry", async () => {
    const rejected = await collectedAndSubmitted();
    await expect(
      rejectCase(rejected.labId, rejected.caseId, rejected.pathologistId, ""),
    ).rejects.toThrow();
    await rejectCase(
      rejected.labId,
      rejected.caseId,
      rejected.pathologistId,
      "Please recheck specimen",
    );
    expect(
      (await withLab(rejected.labId, (tx) => tx.select().from(cases)))[0],
    ).toMatchObject({
      stage: "results_entry",
      reviewNote: "Please recheck specimen",
    });
    const revision = await collectedAndSubmitted();
    await requestRevision(
      revision.labId,
      revision.caseId,
      revision.pathologistId,
      "Repeat the measurement",
    );
    expect(
      (await withLab(revision.labId, (tx) => tx.select().from(cases)))[0].stage,
    ).toBe("results_entry");
  });

  it("another lab owner cannot collect, enter or approve", async () => {
    const a = await fixture();
    const b = await fixture();
    await expect(
      collectSample(a.labId, a.sampleId, b.ownerId),
    ).rejects.toThrow();
    await collectSample(a.labId, a.sampleId, a.technicianId);
    await expect(
      saveResults(
        a.labId,
        a.caseId,
        [{ itemId: a.itemId, parameterId: a.parameterId, value: "14" }],
        true,
        b.ownerId,
      ),
    ).rejects.toThrow();
    await saveResults(
      a.labId,
      a.caseId,
      [{ itemId: a.itemId, parameterId: a.parameterId, value: "14" }],
      true,
      a.technicianId,
    );
    await expect(approveCase(a.labId, a.caseId, b.ownerId)).rejects.toThrow();
  });

  it("approval preserves submitted clinical flags, ranges, units and names after catalogue edits", async () => {
    const f = await collectedAndSubmitted();
    await withLab(f.labId, async (tx) => {
      await tx
        .update(testParameters)
        .set({ name: "Changed catalogue name", unit: "mg/dL" })
        .where(eq(testParameters.id, f.parameterId));
      await tx
        .update(parameterRanges)
        .set({ low: "1", high: "10", critLow: "0", critHigh: "12" })
        .where(eq(parameterRanges.parameterId, f.parameterId));
    });
    await approveCase(f.labId, f.caseId, f.pathologistId);
    const report = (
      await withLab(f.labId, (tx) => tx.select().from(reports))
    )[0];
    const snapshot = report.snapshot as {
      tests: {
        parameters: {
          name: string;
          unit: string;
          value: string;
          flag: string;
          reference: string;
        }[];
      }[];
    };
    expect(snapshot.tests[0].parameters[0]).toMatchObject({
      name: "Haemoglobin",
      unit: "g/dL",
      value: "17.5",
      flag: "N",
    });
    expect(snapshot.tests[0].parameters[0].reference).toContain("14");
    expect(snapshot.tests[0].parameters[0].reference).toContain("22");
  });
});
