import { syntheticPreview } from "../../src/server/settings-preview";
import { MASTER_TESTS } from "../../src/server/catalog/master-tests";
import { makeSummary } from "../../src/lib/patient-summary";
import { calculateReportRows } from "../../src/lib/report-calculations";
import { pickRange, rangeText } from "../../src/server/results/ranges";

export function exampleReport(codes: string[]) {
  const report = syntheticPreview({
    lab: {
      id: "91000000-0000-4000-8000-000000000001",
      name: "Example Diagnostic Laboratory",
      customerCode: "DEMO",
    },
    settings: {
      address: "10 Example Road, Sample City",
      email: "office@example.test",
      phone: null,
      phone2: null,
      gstin: null,
      registration: null,
      nabl: null,
      iso: null,
      print: {},
    },
    signatories: [
      {
        name: "Dr Example",
        qualification: "MD (Pathology)",
        designation: "Consultant Pathologist",
        registration: "DEMO 100",
        image: null,
        alwaysPrint: true,
      },
    ],
  });
  report.patient.gender = "F";
  report.invoice.doctorName = "Demo Clinician";
  report.approvedAt = "2026-01-10T14:41:00Z";
  report.samples = [
    {
      accession: "DEMO-010",
      sampleType: "Serum",
      collectedAt: "2026-01-10T12:00:00Z",
      receivedAt: "2026-01-10T12:15:00Z",
    },
  ];
  report.invoice.number = "DEMO/25-26/000001";
  const values: Record<string, string> = {
    "Total cholesterol": "212",
    Triglycerides: "130",
    "HDL cholesterol": "50",
    "LDL cholesterol": "136",
    AST: "26",
    ALT: "20",
  };
  report.tests = codes.map((code) => {
    const t = MASTER_TESTS.find((t) => t.code === code)!;
    const parameters = t.parameters.map((p, i) => {
      const bands = p.ranges.map((r, index) => ({
        ...r,
        id: String(index),
        parameterId: String(i),
        labId: report.lab.id,
        low: r.low ?? null,
        high: r.high ?? null,
        textNormal: r.textNormal ?? null,
        critLow: r.critLow ?? null,
        critHigh: r.critHigh ?? null,
      }));
      const band = pickRange(bands, {
        gender: "F",
        ageDays: report.patient.ageDays,
      });
      const fallback =
        band?.low && band.high
          ? (Number(band.low) + Number(band.high)) / 2
          : Number(band?.low ?? band?.high ?? 1);
      return {
        id: String(i),
        name: p.name,
        unit: p.unit,
        method: p.method,
        reference: band ? rangeText(band) : "",
        value: values[p.name] ?? String(Number(fallback.toFixed(p.decimals))),
        reportRange:
          p.name === "Total cholesterol"
            ? "Desirable: < 200\nBorderline high: 200–239\nHigh: ≥ 240"
            : undefined,
        flag: p.name === "Total cholesterol" ? "H" : "N",
        interpretation: p.interpretation ?? null,
      };
    });
    return {
      id: code,
      itemId: code,
      name: t.name,
      code,
      sampleType: t.sampleType,
      department: t.category,
      method: t.method,
      notes: t.notes,
      tatHours: t.tatHours,
      parameters,
      calculated: calculateReportRows(code, parameters),
    };
  });
  report.summary = makeSummary(report.tests, "en", true);
  return report;
}
