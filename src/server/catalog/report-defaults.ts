// Starting methods for catalogue setup. Each lab can edit these for its analyser.
const panelMethods: Record<string, string> = {
  CBC: "Automated cell count",
  ESR: "Westergren",
  BLOOD_GROUP: "Agglutination",
  GLU_F: "Hexokinase",
  GLU_PP: "Hexokinase",
  GLU_R: "Hexokinase",
  HBA1C: "HPLC",
  LIPID: "Enzymatic colorimetric",
  THYROID: "Chemiluminescence immunoassay",
  WIDAL: "Agglutination",
  HBSAG: "Immunoassay",
  MALARIA: "Microscopy",
  DENGUE_NS1: "Immunoassay",
  DENGUE_IGG: "Immunoassay",
  DENGUE_IGM: "Immunoassay",
  CRP: "Immunoturbidimetry",
  RA: "Immunoturbidimetry",
  ASO: "Immunoturbidimetry",
  CALCIUM: "Colorimetric",
  ELECTROLYTES: "Ion-selective electrode",
  VIT_D: "Immunoassay",
  VIT_B12: "Immunoassay",
  URIC_ACID: "Uricase",
};
const chemistry: Record<string, string> = {
  "Bilirubin total": "Diazo",
  "Bilirubin direct": "Diazo",
  ALT: "IFCC",
  AST: "IFCC",
  "Alkaline phosphatase": "Kinetic photometry",
  "Total protein": "Biuret",
  Albumin: "Dye binding",
  Globulin: "Calculated",
  "Blood urea nitrogen": "Urease",
  Creatinine: "Enzymatic",
  "Uric acid": "Uricase",
};
export function catalogueMethod(code: string, name: string): string {
  if (code === "KFT" || code === "LFT") return chemistry[name] ?? "";
  if (code === "ELECTROLYTES" && name === "Bicarbonate") return "Enzymatic";
  if (code === "CBC" && ["MCH", "MCHC"].includes(name)) return "Calculated";
  if (code === "STOOL" && name === "Occult blood") return "Immunochemical";
  if (code === "SEMEN" && name === "Total sperm number") return "Calculated";
  if (code === "CBC" && name === "Hb") return "Photometry";
  if (code === "URINE")
    return ["Appearance", "Colour"].includes(name)
      ? "Visual"
      : name === "Microscopy"
        ? "Microscopy"
        : "Reagent strip";
  if (code === "STOOL" || code === "SEMEN") {
    if (["Appearance", "Colour", "Consistency", "Volume"].includes(name))
      return "Physical examination";
    if (name === "Comments") return "";
    return "Microscopy";
  }
  return panelMethods[code] ?? "";
}
export const interpretationNotes: Record<string, string> = {
  CBC: "Red cells carry oxygen, white cells help fight infection and platelets help blood clot. Read the counts together with the patient’s age and symptoms.",
  LFT: "Bilirubin, liver enzymes and proteins give different information about the liver. A single value does not establish the cause of a change.",
  KFT: "Kidney markers help assess how the body clears waste. Hydration, diet and medicines can affect these values.",
  LIPID:
    "Cholesterol and triglycerides are blood fats. Your clinician considers these values alongside your age, blood pressure and other risk factors.",
  THYROID:
    "TSH helps regulate thyroid hormone production. Total hormone levels can be affected by pregnancy, medicines and binding proteins.\nFinding | Clinical follow-up\nRaised TSH | Interpret with free T4.\nLow TSH | Interpret with free T4 and, when appropriate, T3.",
};
