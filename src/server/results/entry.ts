import { acceptsResult, implausible } from "../../lib/result-validation";
import { and, eq, inArray, sql } from "drizzle-orm";
import {
  auditLog,
  labSettings,
  cases,
  counters,
  doctors,
  invoiceItems,
  invoices,
  parameterRanges,
  patients,
  reports,
  results,
  samples,
  testParameters,
  tests,
} from "../db/schema";
import { withLab, type Tx } from "../db/tenant";
import { authorizeLab } from "../billing/context";
import { PublicError } from "../http-error";
import { pickRange, rangeText } from "./ranges";
import { reportedFlag } from "./flags";

export async function lockCaseInvoice(tx: Tx, labId: string, caseId: string) {
  const [first] = await tx
    .select()
    .from(cases)
    .where(and(eq(cases.id, caseId), eq(cases.labId, labId)))
    .limit(1);
  if (!first) throw new PublicError("Case not found");
  // Shared first lock with cancellation, payment, and add-test operations.
  const [invoice] = await tx
    .select()
    .from(invoices)
    .where(and(eq(invoices.id, first.invoiceId), eq(invoices.labId, labId)))
    .limit(1)
    .for("update");
  const [caseRow] = await tx
    .select()
    .from(cases)
    .where(eq(cases.id, caseId))
    .limit(1);
  if (
    !invoice ||
    !caseRow ||
    invoice.status === "cancelled" ||
    caseRow.stage === "cancelled"
  )
    throw new PublicError("This case is cancelled");
  return { invoice, caseRow };
}

function accessionDate(date: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "2-digit",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  return ["year", "month", "day"]
    .map((type) => parts.find((part) => part.type === type)?.value)
    .join("");
}

export async function collectSample(
  labId: string,
  sampleId: string,
  userId: string,
) {
  return withLab(labId, async (tx) => {
    await authorizeLab(tx, labId, userId, "samples.collect");
    const [first] = await tx
      .select()
      .from(samples)
      .where(and(eq(samples.id, sampleId), eq(samples.labId, labId)))
      .limit(1);
    if (!first) throw new PublicError("Sample not found");
    const { caseRow } = await lockCaseInvoice(tx, labId, first.caseId);
    const [sample] = await tx
      .select()
      .from(samples)
      .where(eq(samples.id, sampleId))
      .limit(1)
      .for("update");
    if (caseRow.stage === "payment_pending")
      throw new PublicError(
        "Collect the pending payment before collecting samples",
      );
    if (sample.status === "collected") return sample;
    if (caseRow.stage !== "sample_collection")
      throw new PublicError("This sample is not ready for collection");
    const now = new Date();
    const day = accessionDate(now);
    const [counter] = await tx
      .insert(counters)
      .values({ labId, key: `accession:${day}`, value: 1 })
      .onConflictDoUpdate({
        target: [counters.labId, counters.key],
        set: { value: sql`${counters.value} + 1` },
      })
      .returning();
    if (counter.value > 9999)
      throw new PublicError("Daily sample serial limit reached");
    const accession = `${day}-${String(counter.value).padStart(4, "0")}`;
    const [updated] = await tx
      .update(samples)
      .set({
        status: "collected",
        accession,
        collectedAt: now,
        collectedBy: userId,
      })
      .where(eq(samples.id, sampleId))
      .returning();
    const waiting = await tx
      .select({ id: samples.id })
      .from(samples)
      .where(and(eq(samples.caseId, caseRow.id), eq(samples.status, "pending")))
      .limit(1);
    if (!waiting.length)
      await tx
        .update(cases)
        .set({ stage: "results_entry" })
        .where(eq(cases.id, caseRow.id));
    await tx
      .insert(auditLog)
      .values({
        labId,
        userId,
        action: "sample.collected",
        entityId: sampleId,
        details: { accession, caseId: caseRow.id },
      });
    return updated;
  });
}

export async function receiveSample(labId: string, sampleId: string, userId: string) {
  return withLab(labId, async tx => {
    await authorizeLab(tx, labId, userId, "samples.collect");
    const [sample] = await tx.select().from(samples).where(eq(samples.id, sampleId));
    if (!sample) throw new PublicError("Sample not found", 404);
    const { caseRow } = await lockCaseInvoice(tx, labId, sample.caseId);
    const [current] = await tx.select().from(samples).where(eq(samples.id, sampleId));
    if (current.receivedAt) return current;
    if (current.status !== "collected" || !["sample_collection", "results_entry", "pathologist_review"].includes(caseRow.stage))
      throw new PublicError("Choose a collected sample awaiting a report");
    const [saved] = await tx.update(samples).set({receivedAt: new Date()}).where(eq(samples.id, sampleId)).returning();
    await tx.insert(auditLog).values({labId, userId, entityId: sampleId, action: "sample.received"});
    return saved;
  });
}

export async function entryData(tx: Tx, labId: string, caseId: string) {
  const [caseRow] = await tx
    .select()
    .from(cases)
    .where(and(eq(cases.id, caseId), eq(cases.labId, labId)))
    .limit(1);
  if (!caseRow) throw new PublicError("Case not found");
  const [invoice] = await tx
    .select()
    .from(invoices)
    .where(eq(invoices.id, caseRow.invoiceId))
    .limit(1);
  const [masterPatient] = await tx
    .select()
    .from(patients)
    .where(eq(patients.id, caseRow.patientId))
    .limit(1);
  if (!invoice || !masterPatient)
    throw new Error("Case is missing its billing or patient record");
  const visit = caseRow.patientSnapshot;
  // Demographics belong to this visit. A later visit or a master-record edit
  // must never change the reference ranges of earlier clinical work.
  const nullableText = (key: "dob" | "phone" | "email" | "address") =>
    visit[key] === null || typeof visit[key] === "string"
      ? (visit[key] as string | null)
      : masterPatient[key];
  const patient = {
    ...masterPatient,
    name: typeof visit.name === "string" ? visit.name : masterPatient.name,
    salutation:
      typeof visit.salutation === "string"
        ? visit.salutation
        : masterPatient.salutation,
    gender:
      typeof visit.gender === "string" && ["M", "F", "O"].includes(visit.gender)
        ? visit.gender
        : masterPatient.gender,
    ageDays:
      typeof visit.ageDays === "number" &&
      Number.isSafeInteger(visit.ageDays) &&
      visit.ageDays >= 0
        ? visit.ageDays
        : masterPatient.ageDays,
    dob: nullableText("dob"),
    phone: nullableText("phone"),
    email: nullableText("email"),
    address: nullableText("address"),
  };
  const items = await tx
    .select()
    .from(invoiceItems)
    .where(
      and(
        eq(invoiceItems.invoiceId, invoice.id),
        eq(invoiceItems.cancelled, false),
      ),
    );
  const selectedTests = items.length
    ? await tx
        .select()
        .from(tests)
        .where(
          inArray(
            tests.id,
            items.map((item) => item.testId),
          ),
        )
    : [];
  const parameters = selectedTests.length
    ? await tx
        .select()
        .from(testParameters)
        .where(
          inArray(
            testParameters.testId,
            selectedTests.map((test) => test.id),
          ),
        )
        .orderBy(testParameters.position, testParameters.id)
    : [];
  const ranges = parameters.length
    ? await tx
        .select()
        .from(parameterRanges)
        .where(
          inArray(
            parameterRanges.parameterId,
            parameters.map((parameter) => parameter.id),
          ),
        )
    : [];
  const storedResults = await tx
    .select()
    .from(results)
    .where(eq(results.caseId, caseId));
  const caseSamples = await tx
    .select()
    .from(samples)
    .where(eq(samples.caseId, caseId));
  const [doctor] = invoice.doctorId
    ? await tx
        .select()
        .from(doctors)
        .where(eq(doctors.id, invoice.doctorId))
        .limit(1)
    : [];
  return {
    case: caseRow,
    invoice,
    patient,
    items,
    tests: selectedTests,
    parameters: parameters.map(p=>({...p,resultType:p.kind})),
    ranges,
    results: storedResults,
    samples: caseSamples,
    doctor: doctor ?? null,
  };
}

export async function enteredCaseResults(tx: Tx, labId: string, caseId: string, userId: string) {
  const [entry] = await tx.select({ id: auditLog.id }).from(auditLog).where(and(
    eq(auditLog.labId, labId),
    eq(auditLog.entityId, caseId),
    eq(auditLog.userId, userId),
    inArray(auditLog.action, ["results.saved", "results.submitted"]),
    sql`coalesce((${auditLog.details}->>'parameterCount')::integer,0) > 0`,
  )).limit(1);
  return Boolean(entry);
}
export async function getEntryData(
  labId: string,
  caseId: string,
  userId: string,
  mode: "entry" | "review" = "entry",
) {
  return withLab(labId, async (tx) => {
    await authorizeLab(
      tx,
      labId,
      userId,
      mode === "review" ? "reviews.approve" : "test-results.enter",
    );
    const data = await entryData(tx, labId, caseId);
    const [report] = await tx
      .select({ id: reports.id })
      .from(reports)
      .where(
        and(
          eq(reports.caseId, caseId),
          eq(reports.revoked, false),
          eq(reports.superseded, false),
        ),
      )
      .limit(1);
    const [settings]=await tx.select({print:labSettings.print,allowSinglePersonApproval:labSettings.allowSinglePersonApproval}).from(labSettings).where(eq(labSettings.labId,labId));
    const needsSecondApprover=mode==="review" && !report && !settings?.allowSinglePersonApproval && await enteredCaseResults(tx,labId,caseId,userId);
    return { ...data, print:settings?.print, reportPrepared: !!report,needsSecondApprover };
  });
}

export async function saveResults(
  labId: string,
  caseId: string,
  values: { itemId: string; parameterId: string; value: string; confirmed?: boolean; reason?: string }[],
  submit: boolean,
  userId: string,
) {
  if (
    !Array.isArray(values) ||
    values.length > 2000 ||
    typeof submit !== "boolean"
  )
    throw new PublicError("Invalid result submission");
  return withLab(labId, async (tx) => {
    await authorizeLab(tx, labId, userId, "test-results.enter");
    const { caseRow } = await lockCaseInvoice(tx, labId, caseId);
    const [preparedReport] = await tx
      .select({ id: reports.id })
      .from(reports)
      .where(
        and(
          eq(reports.caseId, caseId),
          eq(reports.revoked, false),
          eq(reports.superseded, false),
        ),
      )
      .limit(1);
    if (preparedReport || caseRow.stage !== "results_entry")
      throw new PublicError(
        "These results are locked. Ask the pathologist to request a revision before approval.",
      );
    const data = await entryData(tx, labId, caseId);
    if (
      !data.samples.length ||
      data.samples.some((sample) => sample.status !== "collected")
    )
      throw new PublicError("Collect all samples before entering results");
    const seen = new Set<string>();
    for (const entry of values) {
      const key = `${entry.itemId}:${entry.parameterId}`;
      if (seen.has(key))
        throw new PublicError("A parameter appears more than once");
      seen.add(key);
      const item = data.items.find((item) => item.id === entry.itemId);
      const parameter = data.parameters.find(
        (parameter) =>
          parameter.id === entry.parameterId &&
          parameter.testId === item?.testId,
      );
      if (!item || !parameter)
        throw new PublicError(
          "The result parameter does not belong to this ordered test",
        );
      if (
        typeof entry.value !== "string" ||
        !entry.value.trim() ||
        entry.value.length > 10000
      )
        throw new PublicError("Enter a result value for each parameter");
      const value = entry.value;
      if (!acceptsResult(value, parameter)) {
        const format = parameter.kind === "numeric" ? "finite numeric result with the configured decimal places and qualifiers" : parameter.kind + " result";
        throw new PublicError("Enter a " + format + " for " + parameter.name);
      }
      const existing = data.results.find(r => r.itemId === item.id && r.parameterId === parameter.id);
      let overrideReason: string | null = null;
      if (implausible(value, parameter)) {
        if (existing?.value === value && existing.overrideReason && !entry.confirmed) overrideReason = existing.overrideReason;
        else {
          if (entry.confirmed !== true || typeof entry.reason !== "string" || !entry.reason.trim() || entry.reason.length > 500)
            throw new PublicError("Re-check " + parameter.name + " and enter a reason before saving.");
          overrideReason = entry.reason.trim();
          if (existing?.value !== value || existing.overrideReason !== overrideReason)
            await tx.insert(auditLog).values({labId, userId, entityId: caseId, action: "results.plausibility_override", details: {itemId:item.id, parameterId:parameter.id, value, reason:overrideReason, unit:parameter.unit, possibleMin:parameter.possibleMin, possibleMax:parameter.possibleMax}});
        }
      }
      const reference = pickRange(
        data.ranges.filter((range) => range.parameterId === parameter.id),
        {
          ageDays: data.patient.ageDays,
          gender: data.patient.gender as "M" | "F" | "O",
        },
      );
      let flag = "N";
      if (parameter.kind === "numeric" && reference) flag = reportedFlag(value, reference);
      await tx
        .insert(results)
        .values({
          labId,
          caseId,
          itemId: item.id,
          parameterId: parameter.id,
          parameterName: parameter.name,
          unit: parameter.unit,
          value,
          overrideReason,
          flag,
          reference: rangeText(reference),
        })
        .onConflictDoUpdate({
          target: [results.labId, results.itemId, results.parameterId],
          set: {
            value,
            overrideReason,
            flag,
            parameterName: parameter.name,
            unit: parameter.unit,
            reference: rangeText(reference),
          },
        });
    }
    if (submit) {
      const all = await tx
        .select()
        .from(results)
        .where(eq(results.caseId, caseId));
      for (const item of data.items) {
        const parameters = data.parameters.filter(
          (parameter) => parameter.testId === item.testId,
        );
        if (
          !parameters.length ||
          parameters.some(
            (parameter) =>
              !all.some(
                (result) =>
                  result.itemId === item.id &&
                  result.parameterId === parameter.id &&
                  acceptsResult(result.value, parameter) &&
                  (!implausible(result.value, parameter) || !!result.overrideReason),
              ),
          )
        )
          throw new PublicError(
            "Complete every ordered test parameter before submitting",
          );
      }
      await tx
        .update(cases)
        .set({ stage: "pathologist_review", reviewNote: null })
        .where(eq(cases.id, caseId));
    }
    await tx
      .insert(auditLog)
      .values({
        labId,
        userId,
        action: submit ? "results.submitted" : "results.saved",
        entityId: caseId,
        details: { parameterCount: values.length },
      });
    return { saved: true, submitted: submit };
  });
}
