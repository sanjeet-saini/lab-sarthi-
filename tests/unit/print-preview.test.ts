import { describe, expect, it } from "vitest";
import { syntheticPreview } from "../../src/server/settings-preview";

describe("synthetic print preview", () => {
  it("uses current lab formatting but only clearly marked sample clinical data", () => {
    const data = {
      lab: { id: "91000000-0000-4000-8000-000000000001", name: "Example Lab" },
      settings: {
        address: "Mathura",
        email: "lab@example.in",
        phone: null,
        phone2: null,
        gstin: null,
        registration: null,
        nabl: null,
        iso: null,
        accent: "#125f71",
        print: {
          template: "classic" as const,
          topMm: 25,
          disclaimer: "Configured disclaimer",
          watermark: "Existing watermark",
        },
      },
      signatories: [
        {
          name: "Lab Signatory",
          qualification: "MD",
          image: null,
          alwaysPrint: true,
        },
      ],
    };
    const snapshot = syntheticPreview(data);
    expect(snapshot.lab).toEqual(data.lab);
    expect(snapshot.settings.print).toMatchObject({
      template: "classic",
      topMm: 25,
      disclaimer: "Configured disclaimer",
    });
    expect(snapshot.settings.print.watermark).toMatch(
      /PREVIEW.*NOT A PATIENT REPORT/,
    );
    expect(snapshot.patient.name).toBe("Sample Patient");
    expect(snapshot.patient.phone).toBeNull();
    expect(snapshot.invoice.number).toBe("SAMPLE / NOT A PATIENT REPORT");
    expect(snapshot.tests).toHaveLength(1);
    expect(snapshot.tests[0]).toMatchObject({
      name: "Report layout preview",
      parameters: [
        {
          name: "Example parameter",
          value: "1.0",
          unit: "unit",
          reference: "0–2",
        },
      ],
    });
    expect(snapshot.samples[0].accession).toBe("SAMPLE");
    expect(data.settings.print.watermark).toBe("Existing watermark");
  });
});
