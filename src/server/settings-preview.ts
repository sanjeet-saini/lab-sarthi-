import { makeSummary } from "../lib/patient-summary";
import type { PrintSettings } from "./db/schema";
import type { ReportSnapshot } from "./results/review";

type PreviewData = {
  lab: ReportSnapshot["lab"];
  settings: Omit<ReportSnapshot["settings"], "print"> & {
    print: PrintSettings;
    accent?: string;
  };
  signatories: {
    name: string;
    designation?: string | null;
    registration?: string | null;
    qualification: string;
    image: string | null;
    alwaysPrint: boolean;
  }[];
};

/** Formatting preview deliberately has no patient, invoice or result input. */
export function syntheticPreview(data: PreviewData): ReportSnapshot {
  const now = new Date().toISOString();
  const snapshot:ReportSnapshot = {
    lab: { ...data.lab },
    settings: {
      ...data.settings,
      print: {
        ...data.settings.print,
        watermark: "PREVIEW — NOT A PATIENT REPORT",
      },
    },
    patient: {
      name: "Sample Patient",
      number: 1, salutation: "Ms",
      ageDays: 30 * 365,
      gender: "O",
      phone: null,
      address: null,
    },
    invoice: {
      number: "SAMPLE / NOT A PATIENT REPORT",
      visitNumber: 1, panelName: "Example screening panel", referringCentre: "Example collection centre",
      createdAt: now,
      doctorName: "Illustrative preview only",
    },
    tests: [
      {
        id: "preview-test",
        itemId: "preview-item",
        name: "Report layout preview",
        code: "SAMPLE",
        sampleType: "Sample specimen",
        method: "Illustrative only",
        tatHours: 24,
        parameters: [
          {
            id: "preview-parameter",
            name: "Example parameter",
            unit: "unit",
            value: "1.0",
            flag: "N",
            reference: "0–2",
            interpretation:
              "Layout example only. This is not a clinical result.",
          },
        ],
      },
    ],
    signatories: data.signatories
      .slice(0, 4)
      .map((signatory, index) => ({
        name: signatory.name,
        designation: signatory.designation, registration: signatory.registration,
        qualification: signatory.qualification,
        image: signatory.image,
        approving: index === 0,
      })),
    samples: [
      { accession: "SAMPLE", sampleType: "Sample specimen", collectedAt: now, receivedAt: now },
    ],
    approvedAt: now,
    approverName: "Sample Authorised Signatory",
  };
  if(data.settings.print.includeSummary!==false) snapshot.summary=makeSummary(snapshot.tests,data.settings.print.summaryLanguage,true);
  return snapshot;
}
