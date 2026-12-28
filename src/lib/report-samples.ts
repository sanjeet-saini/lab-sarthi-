export type SampleRow = [
  parameter: string,
  result: string,
  unit: string,
  reference: string,
];
export type ReportSample = {
  slug: string;
  title: string;
  measures: string;
  specimen: string;
  rows: SampleRow[];
  sources: { title: string; url: string }[];
  note?: string;
};
const adult = {
  title: "NBME adult laboratory values",
  url: "https://www.nbme.org/laboratory-values/",
};
const cbc = {
  title: "MedlinePlus complete blood count",
  url: "https://medlineplus.gov/lab-tests/complete-blood-count-cbc/",
};
export const reportSamples: ReportSample[] = [
  {
    slug: "cbc",
    title: "Complete blood count (CBC)",
    measures:
      "A CBC measures blood-cell counts and related indices, including haemoglobin, to help a clinician assess the blood.",
    specimen: "EDTA whole blood",
    rows: [
      ["Haemoglobin", "14.5", "g/dL", "Male 13.5–17.5 / Female 12.0–16.0"],
      ["Total leucocytes", "7,200", "/µL", "4,500–11,000"],
      ["Platelets", "250,000", "/µL", "150,000–400,000"],
      ["Haematocrit", "44", "%", "Male 41–53 / Female 36–46"],
      ["MCV", "88", "fL", "80–100"],
      ["RBC count", "5.0", "million/µL", "Male 4.3–5.9 / Female 3.5–5.5"],
      ["MCH", "29", "pg", "25–35"],
      ["MCHC", "33", "g/dL", "31–36"],
      ["Neutrophils", "60", "%", "54–62"],
      ["Lymphocytes", "32", "%", "25–33"],
      ["Monocytes", "5", "%", "3–7"],
      ["Eosinophils", "2.5", "%", "1–3"],
      ["Basophils", "0.5", "%", "0–0.75"],
    ],
    sources: [adult, cbc],
  },
  {
    slug: "haemoglobin",
    title: "Haemoglobin",
    measures:
      "Measures the concentration of the oxygen-carrying protein in red blood cells.",
    specimen: "EDTA whole blood",
    rows: [
      ["Haemoglobin", "14.5", "g/dL", "Male 13.5–17.5 / Female 12.0–16.0"],
    ],
    sources: [adult, cbc],
  },
  {
    slug: "platelet-count",
    title: "Platelet count",
    measures:
      "Counts platelets, the blood-cell fragments involved in clot formation.",
    specimen: "EDTA whole blood",
    rows: [["Platelet count", "250,000", "/µL", "150,000–400,000"]],
    sources: [adult, cbc],
  },
  {
    slug: "fasting-blood-sugar",
    title: "Fasting blood sugar",
    measures:
      "Measures glucose in a blood sample collected after the instructed fasting period.",
    specimen: "Fluoride plasma",
    rows: [["Fasting glucose", "90", "mg/dL", "70–100"]],
    sources: [adult],
  },
  {
    slug: "lipid-profile",
    title: "Lipid profile",
    measures:
      "Measures blood lipids used alongside other clinical information when assessing cardiovascular risk.",
    specimen: "Serum",
    rows: [
      ["Total cholesterol", "175", "mg/dL", "Desirable <200"],
      ["Triglycerides", "110", "mg/dL", "<150"],
      ["HDL cholesterol", "52", "mg/dL", ">40"],
      ["LDL cholesterol", "101", "mg/dL", "<160 (general reference)"],
    ],
    sources: [adult],
    note: "Clinical lipid targets depend on cardiovascular risk and may be lower than general reference limits.",
  },
  {
    slug: "lft",
    title: "Liver function test (LFT)",
    measures:
      "Groups bilirubin, enzyme and protein measurements that help a clinician assess liver-related processes.",
    specimen: "Serum",
    rows: [
      ["Total bilirubin", "0.6", "mg/dL", "0.1–1.0"],
      ["Direct bilirubin", "0.2", "mg/dL", "0.0–0.3"],
      ["ALT", "25", "U/L", "10–40"],
      ["AST", "24", "U/L", "12–38"],
      ["Total protein", "7.0", "g/dL", "6.0–7.8"],
      ["Albumin", "4.2", "g/dL", "3.5–5.5"],
    ],
    sources: [adult],
  },
  {
    slug: "thyroid-profile",
    title: "Thyroid profile (TFT)",
    measures:
      "Measures thyroid hormones and thyroid-stimulating hormone to support assessment of thyroid function.",
    specimen: "Serum",
    rows: [
      ["Total T3", "140", "ng/dL", "100–200"],
      ["Total T4", "8.0", "µg/dL", "5–12"],
      ["TSH", "2.0", "µIU/mL", "0.4–4.0"],
    ],
    sources: [adult],
  },
  {
    slug: "vitamin-b12",
    title: "Vitamin B12",
    measures:
      "Measures serum vitamin B12, a nutrient involved in blood-cell formation and nervous-system function.",
    specimen: "Serum",
    rows: [["Vitamin B12", "450", "pg/mL", "232–1,245 (assay-specific)"]],
    sources: [
      {
        title: "University of Iowa vitamin B12 assay",
        url: "https://www.healthcare.uiowa.edu/path_handbook/rhandbook/test1953.html",
      },
    ],
  },
  {
    slug: "psa",
    title: "Prostate-specific antigen (PSA)",
    measures:
      "Measures a protein made by prostate cells. Interpretation considers age, symptoms and other clinical findings.",
    specimen: "Serum",
    rows: [
      [
        "Total PSA",
        "1.2",
        "ng/mL",
        "40-49 years <=2.5; 50-59 <=3.5; 60-69 <=4.5; 70+ <=6.5",
      ],
    ],
    sources: [
      {
        title: "Mayo Clinic Laboratories PSA intervals",
        url: "https://www.mayocliniclabs.com/test-catalog/Overview/9284",
      },
      {
        title: "MedlinePlus PSA test",
        url: "https://medlineplus.gov/lab-tests/prostate-specific-antigen-psa-test/",
      },
    ],
    note: "Interpret PSA alongside clinical assessment and any indicated follow-up tests.",
  },
  {
    slug: "urine-routine",
    title: "Urine routine",
    measures:
      "Examines urine appearance and chemical findings, with microscopy where performed.",
    specimen: "Fresh midstream urine",
    rows: [
      ["Appearance", "Clear", "—", "Clear"],
      ["Colour", "Yellow", "—", "Yellow"],
      ["Protein", "Negative", "—", "Negative"],
      ["Glucose", "Negative", "—", "Negative"],
      ["Ketones", "Negative", "—", "Negative"],
      ["Blood", "Negative", "—", "Negative"],
    ],
    sources: [
      {
        title: "MedlinePlus urinalysis",
        url: "https://medlineplus.gov/ency/article/003579.htm",
      },
    ],
  },
  {
    slug: "widal",
    title: "Widal agglutination",
    measures:
      "Records agglutinating antibody titres against selected Salmonella antigens.",
    specimen: "Serum",
    rows: [
      ["S. typhi O", "<1:20", "titre", "Local validated cut-off"],
      ["S. typhi H", "<1:20", "titre", "Local validated cut-off"],
      ["S. paratyphi AH", "<1:20", "titre", "Local validated cut-off"],
      ["S. paratyphi BH", "<1:20", "titre", "Local validated cut-off"],
    ],
    sources: [
      {
        title: "CDC typhoid clinical guidance",
        url: "https://www.cdc.gov/typhoid-fever/hcp/clinical-guidance/index.html",
      },
    ],
    note: "Laboratories validate local titre cut-offs. CDC advises against using Widal for diagnosis because of false-positive results. Apply the laboratory’s validated local criteria.",
  },
  {
    slug: "hbsag",
    title: "Hepatitis B surface antigen (HBsAg)",
    measures:
      "Detects hepatitis B surface antigen in blood as part of an assessment for hepatitis B infection.",
    specimen: "Serum",
    rows: [
      [
        "HBsAg",
        "Non-reactive",
        "Qualitative",
        "Non-reactive; assay-specific cut-off",
      ],
    ],
    sources: [
      {
        title: "MedlinePlus hepatitis testing",
        url: "https://medlineplus.gov/lab-tests/hepatitis-testing/",
      },
    ],
  },
];
