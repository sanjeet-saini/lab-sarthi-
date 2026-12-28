import { autoQueue } from "../whatsapp/reports";
import { makeSummary, languages, type Summary, type SummaryParam } from "../../lib/patient-summary";
import { calculateReportRows } from "../../lib/report-calculations";
import { testCategories } from "../db/schema";
import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import {
  auditLog,
  cases,
  labSettings,
  reports,
  signatories,
  type PrintSettings,
} from "../db/schema";
import { withLab } from "../db/tenant";
import { authorizeLab } from "../billing/context";
import { PublicError } from "../http-error";
import { enteredCaseResults, entryData, lockCaseInvoice } from "./entry";

export type ReportSnapshot = {
  formatVersion?: 2;
  summary?: Summary;
  lab: { id: string; name: string; customerCode?: string };
  pendingTests?: string[];
  settings: {
    address: string;
    email: string;
    phone: string | null;
    phone2: string | null;
    gstin: string | null;
    registration: string | null;
    nabl: string | null;
    iso: string | null;
    print: PrintSettings;
    accent?: string;
  };
  patient: {
    name: string;
    number?: number;
    salutation: string;
    ageDays: number;
    gender: string;
    phone: string | null;
    address: string | null;
  };
  invoice: { visitNumber?: number; panelName?: string | null; referringCentre?: string | null; number: string; createdAt: string; doctorName: string | null };
  tests: {
    id: string;
    notes?: string | null;
    referenceSource?: string | null;
    calculated?: ReturnType<typeof calculateReportRows>;
    department?: string;
    itemId: string;
    name: string;
    code: string;
    sampleType: string;
    method: string | null;
    tatHours: number;
    parameters: (SummaryParam & {
      id: string;
      name: string;
      unit: string;
      value: string;
      flag: string;
      reference: string;
      method?: string | null;
      reportRange?: string | null;
      interpretation: string | null;
    })[];
  }[];
  signatories: {
    name: string;
    designation?: string | null;
    registration?: string | null;
    qualification: string;
    image: string | null;
    approving: boolean;
  }[];
  samples: {
    accession: string | null;
    sampleType: string;
    receivedAt?: string | null;
    collectedAt: string | null;
  }[];
  approvedAt: string;
  approverName: string;
};
type Renderer = (labId: string, reportId: string) => Promise<string>;
let testRenderer: Renderer | null = null;
export function setReportRendererForTests(renderer: Renderer | null) {
  if (process.env.NODE_ENV === "production")
    throw new Error("Test report renderer disabled");
  testRenderer = renderer;
}

export async function approveCase(
  labId: string,
  caseId: string,
  userId: string,
  edits?: unknown,
  pendingTests?: unknown,
) {
  const prepared = await withLab(labId, async (tx) => {
    const { user, lab } = await authorizeLab(
      tx,
      labId,
      userId,
      "reviews.approve",
    );
    const { caseRow } = await lockCaseInvoice(tx, labId, caseId);
    const [existing] = await tx
      .select()
      .from(reports)
      .where(
        and(
          eq(reports.caseId, caseId),
          eq(reports.revoked, false),
          eq(reports.superseded, false),
        ),
      )
      .limit(1);
    if (existing) {
      return existing;
    }
    if (caseRow.stage !== "pathologist_review")
      throw new PublicError("Submit results for pathologist review first");
    const data = await entryData(tx, labId, caseId);
    if (data.samples.some((sample) => sample.status !== "collected"))
      throw new PublicError("Collect all samples before approving");
    const [settings] = await tx
      .select()
      .from(labSettings)
      .where(eq(labSettings.labId, labId))
      .limit(1);
    if (!settings)
      throw new PublicError("Complete the lab setup before approving reports");
    if (!settings.allowSinglePersonApproval && await enteredCaseResults(tx, labId, caseId, userId)) {
      throw new PublicError("A second user must approve results you entered.", 403);
    }
    const configuredSignatories = await tx
      .select()
      .from(signatories)
      .where(eq(signatories.labId, labId));
    const approving = configuredSignatories.find(
      (signatory) => signatory.userId === userId,
    );
    const now = new Date();
    const categories = await tx.select().from(testCategories).where(eq(testCategories.labId,labId));
    const snapshot: ReportSnapshot = {
      formatVersion: 2,
      lab: { id: lab.id, name: lab.name, customerCode: lab.customerCode },
      settings: {
        address: settings.address,
        email: settings.email,
        phone: settings.phone,
        phone2: settings.phone2,
        gstin: settings.gstin,
        registration: settings.registration,
        nabl: settings.nabl,
        iso: settings.iso,
        print: {...settings.print, template: settings.print.template ?? "classic"},
        accent: settings.accent,
      },
      patient: {
        number: data.patient.patientNumber,
        name: data.patient.name,
        salutation: data.patient.salutation,
        ageDays: data.patient.ageDays,
        gender: data.patient.gender,
        phone: data.patient.phone,
        address: data.patient.address,
      },
      invoice: {
        visitNumber: data.invoice.visitNumber,
        referringCentre: data.invoice.referringCentre,
        panelName: data.invoice.panelName,
        number: data.invoice.number,
        createdAt: data.invoice.createdAt.toISOString(),
        doctorName: data.doctor?.name ?? null,
      },
      tests: data.items.map((item) => {
        const test = data.tests.find((test) => test.id === item.testId);
        if (!test) throw new PublicError("An ordered test is unavailable");
        const parameters = data.parameters.filter(
          (parameter) => parameter.testId === test.id,
        );
        if (!parameters.length)
          throw new PublicError("Every ordered test needs result parameters");
        return {
          id: test.id,
          itemId: item.id,
          name: item.name,
          code: test.code,
          department:categories.find(c=>c.id===test.categoryId)?.name ?? "Laboratory",
          sampleType: item.sampleType,
          notes: test.notes,
          referenceSource: test.referenceSource,
          method: test.method,
          tatHours: test.tatHours,
          parameters: parameters.map((parameter) => {
            const result = data.results.find(
              (result) =>
                result.itemId === item.id &&
                result.parameterId === parameter.id,
            );
            if (!result?.value.trim())
              throw new PublicError("Complete all results before approving");
            return {
              id: parameter.id,
              name: result.parameterName,
              unit: result.unit,
              value: result.value,
              method: parameter.method,
              reportRange: parameter.reportRange,
              kind:parameter.kind,summaryTemplate:parameter.summaryTemplate,
              flag: result.flag,
              reference: result.reference,
              interpretation: parameter.interpretation,
            };
          }),
        };
      }),
      signatories: [
        {
          name: approving?.name ?? user.name,
          designation: approving?.designation,
          registration: approving?.registration,
          qualification: approving?.qualification ?? "",
          image: approving?.image ?? null,
          approving: true,
        },
        ...configuredSignatories
          .filter(
            (signatory) =>
              signatory.id !== approving?.id && signatory.alwaysPrint,
          )
          .slice(0, 3)
          .map((signatory) => ({
            name: signatory.name,
            designation: signatory.designation,
            registration: signatory.registration,
            qualification: signatory.qualification,
            image: signatory.image,
            approving: false,
          })),
      ],
      samples: data.samples.map((sample) => ({
        receivedAt: sample.receivedAt?.toISOString() ?? null,
        accession: sample.accession,
        sampleType: sample.sampleType,
        collectedAt: sample.collectedAt?.toISOString() ?? null,
      })),
      approvedAt: now.toISOString(),
      approverName: user.name,
    };
    for (const test of snapshot.tests)
      test.calculated = calculateReportRows(test.code, test.parameters);
    if (pendingTests !== undefined) {
      if (!Array.isArray(pendingTests) || pendingTests.length > 50 ||
          pendingTests.some(name => typeof name !== "string" || !name.trim() || name.length > 160))
        throw new PublicError("Enter up to 50 pending test names of up to 160 characters each");
      const included = new Set(snapshot.tests.map(t=>t.name.trim().toLowerCase()));
      if (pendingTests.some(name=>included.has(name.trim().toLowerCase())))
        throw new PublicError("A reported test cannot also be listed as pending");
      snapshot.pendingTests = [...new Set(pendingTests.map(name=>name.trim()))];
    }
    if (settings.print.includeSummary !== false) {
      const inputs=snapshot.tests.map(t=>({...t,parameters:t.parameters.map(p=>({...p,overrideReason:data.results.find(r=>r.itemId===t.itemId && r.parameterId===p.id)?.overrideReason}))}));
      const summary=makeSummary(inputs,settings.print.summaryLanguage,true);
      if(edits!==undefined) {
        if(!edits || typeof edits!=="object" || Array.isArray(edits)) throw new PublicError("Invalid summary changes");
        const preview=makeSummary(inputs,settings.print.summaryLanguage,false);
        for(const [id,changes] of Object.entries(edits)) {
          const block=summary.blocks.find(b=>b.id===id);
          if(!block || !changes || typeof changes!=="object" || Array.isArray(changes)) throw new PublicError("Invalid summary test");
          for(const [lang,text] of Object.entries(changes)) {
            if((lang!=="en" && lang!=="hi") || !languages(summary).includes(lang) || typeof text!=="string" || !text.trim() || text.length>8000) throw new PublicError("Invalid summary text");
            const before=preview.blocks.find(b=>b.id===id)!.text[lang];
            if(text===before)continue;
            if(inputs.find(t=>t.itemId===id)!.parameters.some(p=>p.overrideReason)) {
              // Merge the clinician's note without losing findings released at approval.
              block.text[lang]+=" "+text.trim();
            } else block.text[lang]=text.trim();
            await tx.insert(auditLog).values({labId,userId,entityId:caseId,action:"report.summary_edited",details:{itemId:id,language:lang,before,after:text.trim()}});
          }
        }
      }
      snapshot.summary=summary;
    }
    if (!snapshot.tests.length)
      throw new PublicError("An empty case cannot be approved");
    const [report] = await tx
      .insert(reports)
      .values({
        labId,
        caseId,
        token: randomBytes(16).toString("base64url"),
        approvedBy: userId,
        approvedAt: now,
        snapshot: snapshot as unknown as Record<string, unknown>,
      })
      .returning();
    await tx
      .insert(auditLog)
      .values({
        labId,
        userId,
        action: "report.approval_prepared",
        entityId: report.id,
        details: { caseId },
      });
    return report;
  });
  if (prepared.pdfPath) return prepared;
  // Chromium and filesystem work deliberately run outside the database lock.
  // The prepared snapshot locks clinical editing even if rendering needs a retry.
  const renderer =
    testRenderer ?? (await import("../report/pdf")).renderReportPdf;
  const pdfPath = await renderer(labId, prepared.id);
  return withLab(labId, async (tx) => {
    await authorizeLab(tx, labId, userId, "reviews.approve");
    await lockCaseInvoice(tx, labId, caseId);
    const [current] = await tx
      .select()
      .from(reports)
      .where(and(eq(reports.id, prepared.id), eq(reports.caseId, caseId)))
      .limit(1)
      .for("update");
    if (!current || current.revoked || current.superseded)
      throw new PublicError("This report is no longer available");
    if (current.pdfPath) return current;
    const [updated] = await tx
      .update(reports)
      .set({ pdfPath })
      .where(eq(reports.id, prepared.id))
      .returning();
    await tx
      .update(cases)
      .set({ stage: "report_ready", reviewNote: null })
      .where(eq(cases.id, caseId));
    await tx
      .insert(auditLog)
      .values({
        labId,
        userId,
        action: "report.approved",
        entityId: prepared.id,
        details: { caseId },
      });
    await autoQueue(tx, labId, caseId);
    return updated;
  });
}

async function returnForEntry(
  labId: string,
  caseId: string,
  userId: string,
  note: string,
  action: string,
) {
  const reviewNote = note.trim();
  if (!reviewNote || reviewNote.length > 2000)
    throw new PublicError("Add a review note of up to 2000 characters");
  return withLab(labId, async (tx) => {
    await authorizeLab(tx, labId, userId, "reviews.approve");
    const { caseRow } = await lockCaseInvoice(tx, labId, caseId);
    const [prepared] = await tx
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
    if (prepared || caseRow.stage !== "pathologist_review")
      throw new PublicError("This report is locked for approval");
    await tx
      .update(cases)
      .set({ stage: "results_entry", reviewNote })
      .where(eq(cases.id, caseId));
    await tx
      .insert(auditLog)
      .values({
        labId,
        userId,
        action,
        entityId: caseId,
        details: { note: reviewNote },
      });
    return { stage: "results_entry", reviewNote };
  });
}
export async function rejectCase(
  labId: string,
  caseId: string,
  userId: string,
  note: string,
) {
  return returnForEntry(labId, caseId, userId, note, "review.rejected");
}
export async function requestRevision(
  labId: string,
  caseId: string,
  userId: string,
  note: string,
) {
  return returnForEntry(
    labId,
    caseId,
    userId,
    note,
    "review.revision_requested",
  );
}
