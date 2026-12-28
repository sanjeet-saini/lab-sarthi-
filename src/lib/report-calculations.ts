type Measurement = { name: string; unit: string; value: string };
export type CalculatedRow = {
  name: string;
  value: string;
  unit: string;
  method: "Calculated";
};

/** Only combine exact, non-negative measurements in the catalogue units. */
export function calculateReportRows(
  code: string,
  measurements: Measurement[],
): CalculatedRow[] {
  if (code !== "LIPID" && code !== "LFT") return [];
  const rows: CalculatedRow[] = [];
  function read(name: string, unit: string) {
    const matches = measurements.filter(
      (p) => p.name === name && p.unit === unit,
    );
    if (
      matches.length !== 1 ||
      !/^\d+(?:\.\d+)?$/.test(matches[0].value.trim())
    )
      return NaN;
    return Number(matches[0].value);
  }
  function add(name: string, value: number, unit: string) {
    if (
      Number.isFinite(value) &&
      value >= 0 &&
      !measurements.some((p) => p.name.toLowerCase() === name.toLowerCase())
    )
      rows.push({
        name,
        value: String(Number(value.toFixed(2))),
        unit,
        method: "Calculated",
      });
  }
  if (code === "LFT") {
    add("SGOT/SGPT ratio", read("AST", "U/L") / read("ALT", "U/L"), "Ratio");
    return rows;
  }
  const total = read("Total cholesterol", "mg/dL");
  const tg = read("Triglycerides", "mg/dL");
  const hdl = read("HDL cholesterol", "mg/dL");
  const ldl = read("LDL cholesterol", "mg/dL");
  if (tg < 400) add("VLDL cholesterol (estimated)", tg / 5, "mg/dL");
  add("Non-HDL cholesterol", total - hdl, "mg/dL");
  add("Chol/HDL ratio", total / hdl, "Ratio");
  add("TGL/HDL ratio", tg / hdl, "Ratio");
  add("HDL/LDL ratio", hdl / ldl, "Ratio");
  add("LDL/HDL ratio", ldl / hdl, "Ratio");
  return rows;
}
