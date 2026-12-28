import { expect, it } from "vitest";
import { calculateReportRows } from "../../src/lib/report-calculations";
const lipid = [
  "Total cholesterol",
  "Triglycerides",
  "HDL cholesterol",
  "LDL cholesterol",
].map((name, i) => ({
  name,
  unit: "mg/dL",
  value: ["200", "125", "50", "125"][i],
}));
it("calculates six lipid indices and the AST to ALT ratio from exact measurements", () => {
  expect(calculateReportRows("LIPID", lipid).map((r) => r.value)).toEqual([
    "25",
    "150",
    "4",
    "2.5",
    "0.4",
    "2.5",
  ]);
  expect(
    calculateReportRows("LFT", [
      { name: "AST", unit: "U/L", value: "25" },
      { name: "ALT", unit: "U/L", value: "20" },
    ])[0].value,
  ).toBe("1.25");
});
it("omits undefined ratios, qualified inputs, incompatible units and high-TG VLDL estimates", () => {
  expect(
    calculateReportRows(
      "LIPID",
      lipid.map((r, i) => ({ ...r, value: ["<200", "400", "0", "0"][i] })),
    ),
  ).toEqual([]);
  expect(
    calculateReportRows(
      "LIPID",
      lipid.map((r) => ({ ...r, unit: "mmol/L" })),
    ),
  ).toEqual([]);
});
