/** Editable starting points, reviewed against the primary sources below on 17 November 2026. */
export const DEFAULT_RANGE_NOTICE =
  "Reference ranges are defaults. Your pathologist must check them before use.";
export const CATALOGUE_SOURCES = {
  adult: "https://www.nbme.org/laboratory-values/",
  pediatric:
    "https://www.healthcare.uiowa.edu/path_handbook/appendix/heme/pediatric_normals.html",
  a1c: "https://dlmp.uw.edu/test-guide/view/A1C",
  vitaminD: "https://dlmp.uw.edu/test-guide/view/VITDG2",
  b12: "https://www.healthcare.uiowa.edu/path_handbook/rhandbook/test1953.html",
  crp: "https://www.healthcare.uiowa.edu/path_handbook/rhandbook/test347.html",
  rf: "https://pathology.uhsussex.nhs.uk/pug/biochemistry-immunology/biochemistry-tests/441-rheumatoid-factor",
  aso: "https://www.healthcare.uiowa.edu/path_handbook/handbook/test2657.html",
  semen:
    "https://uroweb.org/guidelines/sexual-and-reproductive-health-2022/chapter/male-infertility",
  urine: "https://medlineplus.gov/ency/article/003579.htm",
  stool: "https://medlineplus.gov/lab-tests/ova-and-parasite-test/",
  dengue:
    "https://www.cdc.gov/dengue/hcp/diagnosis-testing/serologic-tests-for-dengue-virus.html",
  malaria: "https://www.cdc.gov/malaria/hcp/diagnosis-testing/index.html",
  widal: "https://www.cdc.gov/typhoid-fever/hcp/clinical-guidance/index.html",
  bloodGroup: "https://medlineplus.gov/ency/article/003345.htm",
  glucose2h: "https://uvmlabs.testcatalog.org/show/LAB2182-1",
} as const;
import { testPurpose } from "../../lib/patient-summary";
import { catalogueMethod, interpretationNotes } from "./report-defaults";

export type MasterRange = {
  gender: "M" | "F" | "any";
  ageMinDays: number;
  ageMaxDays: number;
  low?: string | null;
  high?: string | null;
  critLow?: string | null;
  critHigh?: string | null;
  textNormal?: string | null;
};
export type MasterParameter = {
  name: string;
  unit: string;
  kind: "numeric" | "text";
  decimals: number;
  method?: string;
  interpretation?: string;
  ranges: MasterRange[];
};
export type MasterTest = {
  name: string;
  code: string;
  category: string;
  sampleType: string;
  notes: string;
  container: string;
  method: string;
  tatHours: number;
  pricePaise: bigint;
  parameters: MasterParameter[];
  sources: string[];
};
const ADULT = 18 * 365;
const END = 73000;
const range = (
  low: string | null,
  high: string | null,
  gender: MasterRange["gender"] = "any",
  ageMinDays = ADULT,
  ageMaxDays = END,
): MasterRange => ({ gender, ageMinDays, ageMaxDays, low, high });
const numeric = (
  name: string,
  unit: string,
  low: string | null,
  high: string | null,
  extra: Partial<MasterParameter> = {},
): MasterParameter => ({
  name,
  unit,
  kind: "numeric",
  decimals: 2,
  ranges: [range(low, high)],
  ...extra,
});
const text = (
  name: string,
  normal = "Negative",
  interpretation?: string,
): MasterParameter => ({
  name,
  unit: "",
  kind: "text",
  decimals: 0,
  interpretation,
  ranges: [
    { gender: "any", ageMinDays: 0, ageMaxDays: END, textNormal: normal },
  ],
});
const test = (
  code: string,
  name: string,
  category: string,
  sampleType: string,
  parameters: MasterParameter[],
  sources: string[] = [CATALOGUE_SOURCES.adult],
): MasterTest => ({
  code,
  name,
  category,
  sampleType,
  container:
    sampleType === "EDTA blood"
      ? "EDTA tube"
      : sampleType === "Serum"
        ? "Serum tube"
        : "Sterile specimen container",
  method: "",
  tatHours: 24,
  pricePaise: 0n,
  notes: interpretationNotes[code] ?? (testPurpose(code).en + " Read these findings alongside your symptoms and clinical history."),
  parameters: parameters.map(p => ({...p, method: catalogueMethod(code,p.name)})),
  sources,
});
const pediatricHb = [
  range("13.4", "19.9", "any", 0, 30),
  range("10.7", "17.1", "any", 31, 59),
  range("9.0", "14.1", "any", 60, 89),
  range("9.5", "14.1", "any", 90, 179),
  range("11.3", "14.1", "any", 180, 364),
  range("10.9", "15.0", "any", 365, 1824),
  range("11.9", "15.0", "any", 1825, 4014),
  range("12.7", "17.7", "M", 4015, ADULT - 1),
  range("11.9", "15.0", "F", 4015, ADULT - 1),
];

/** No prices are invented: each lab enters its own prices before charging patients. */
export const MASTER_TESTS: MasterTest[] = [
  test(
    "CBC",
    "Complete blood count with differential",
    "Haematology",
    "EDTA blood",
    [
      numeric("Hb", "g/dL", null, null, {
        ranges: [
          ...pediatricHb,
          range("13.5", "17.5", "M"),
          range("12.0", "16.0", "F"),
        ],
      }),
      numeric("RBC count", "million/µL", null, null, {
        ranges: [
          range("3.9", "5.9", "any", 0, 30),
          range("3.1", "5.3", "any", 31, 59),
          range("2.7", "4.5", "any", 60, 89),
          range("3.1", "5.1", "any", 90, 179),
          range("3.9", "5.5", "any", 180, 364),
          range("4.3", "5.9", "M"),
          range("3.5", "5.5", "F"),
        ],
      }),
      numeric("Haematocrit", "%", null, null, {
        ranges: [
          range("42", "65", "any", 0, 30),
          range("33", "55", "any", 31, 59),
          range("28", "41", "any", 60, 89),
          range("29", "41", "any", 90, 179),
          range("31", "41", "any", 180, 364),
          range("31", "44", "any", 365, 1824),
          range("35", "44", "any", 1825, 4014),
          range("37", "48", "M", 4015, ADULT - 1),
          range("34", "44", "F", 4015, ADULT - 1),
          range("41", "53", "M"),
          range("36", "46", "F"),
        ],
      }),
      numeric("MCV", "fL", "80", "100", {
        ranges: [
          range("88", "123", "any", 0, 30),
          range("91", "112", "any", 31, 89),
          range("74", "108", "any", 90, 179),
          range("70", "85", "any", 180, 364),
          range("80", "100"),
        ],
      }),
      numeric("MCH", "pg", "25", "35", {
        ranges: [
          range("31", "37", "any", 0, 30),
          range("27", "36", "any", 31, 89),
          range("25", "35", "any", 90, 179),
          range("23", "31", "any", 180, 364),
          range("25", "35"),
        ],
      }),
      numeric("MCHC", "g/dL", "31", "36", {
        ranges: [
          range("28", "36", "any", 0, 179),
          range("32", "36", "any", 180, 364),
          range("31", "36"),
        ],
      }),
      numeric("WBC count", "/µL", "4500", "11000", {
        decimals: 0,
        ranges: [
          range("9000", "30000", "any", 0, 30),
          range("5000", "19500", "any", 31, 89),
          range("6000", "17500", "any", 90, 364),
          range("6000", "17000", "any", 365, 729),
          range("5500", "15500", "any", 730, 1459),
          range("4500", "11000"),
        ],
      }),
      numeric("Neutrophils", "%", "54", "62"),
      numeric("Lymphocytes", "%", "25", "33"),
      numeric("Monocytes", "%", "3", "7"),
      numeric("Eosinophils", "%", "1", "3"),
      numeric("Basophils", "%", "0", "0.75"),
      numeric("Platelet count", "/µL", "150000", "400000", { decimals: 0 }),
    ],
    [CATALOGUE_SOURCES.adult, CATALOGUE_SOURCES.pediatric],
  ),
  test("ESR", "Erythrocyte sedimentation rate", "Haematology", "EDTA blood", [
    numeric("ESR", "mm/hour", null, null, {
      decimals: 0,
      ranges: [range("0", "15", "M"), range("0", "20", "F")],
    }),
  ]),
  test(
    "BLOOD_GROUP",
    "Blood group and Rh typing",
    "Haematology",
    "EDTA blood",
    [text("ABO group", "ABO group"), text("Rh D", "Rh typing")],
    [CATALOGUE_SOURCES.bloodGroup],
  ),
  test("GLU_F", "Glucose — fasting", "Biochemistry", "Fluoride plasma", [
    numeric("Fasting glucose", "mg/dL", "70", "100"),
  ]),
  test(
    "GLU_PP",
    "Glucose — postprandial",
    "Biochemistry",
    "Fluoride plasma",
    [
      numeric("Postprandial glucose", "mg/dL", "70", "139", {
        interpretation:
          "Confirm sampling time and the locally validated post-meal interval.",
      }),
    ],
    [CATALOGUE_SOURCES.glucose2h],
  ),
  test("GLU_R", "Glucose — random", "Biochemistry", "Fluoride plasma", [
    numeric("Random glucose", "mg/dL", null, "140", {
      interpretation: "Interpret with food timing and clinical context.",
    }),
  ]),
  test(
    "HBA1C",
    "Glycated haemoglobin (HbA1c)",
    "Biochemistry",
    "EDTA blood",
    [
      numeric("HbA1c", "%", "4.0", "5.6", {
        ranges: [range("4.0", "5.6", "any", 0, END)],
        interpretation:
          "Interpret with the validated assay and clinical history.",
      }),
    ],
    [CATALOGUE_SOURCES.a1c],
  ),
  test("LFT", "Liver function test", "Biochemistry", "Serum", [
    numeric("Bilirubin total", "mg/dL", "0.1", "1.0"),
    numeric("Bilirubin direct", "mg/dL", "0.0", "0.3"),
    numeric("ALT", "U/L", "10", "40"),
    numeric("AST", "U/L", "12", "38"),
    numeric("Alkaline phosphatase", "U/L", "25", "100"),
    numeric("Total protein", "g/dL", "6.0", "7.8"),
    numeric("Albumin", "g/dL", "3.5", "5.5"),
    numeric("Globulin", "g/dL", "2.3", "3.5"),
  ]),
  test("KFT", "Kidney / renal function test", "Biochemistry", "Serum", [
    numeric("Blood urea nitrogen", "mg/dL", "7", "18"),
    numeric("Creatinine", "mg/dL", "0.6", "1.2"),
    numeric("Uric acid", "mg/dL", "3.0", "8.2"),
  ]),
  test("LIPID", "Lipid profile", "Biochemistry", "Serum", [
    numeric("Total cholesterol", "mg/dL", null, "200"),
    numeric("Triglycerides", "mg/dL", null, "150"),
    numeric("HDL cholesterol", "mg/dL", "40", null),
    numeric("LDL cholesterol", "mg/dL", null, "160", {
      interpretation:
        "Enter a measured value. Clinical treatment targets depend on cardiovascular risk.",
    }),
  ]),
  test("THYROID", "Thyroid profile (T3, T4, TSH)", "Endocrinology", "Serum", [
    numeric("Total T3", "ng/dL", "100", "200"),
    numeric("Total T4", "µg/dL", "5", "12"),
    numeric("TSH", "µIU/mL", "0.4", "4.0"),
  ]),
  test(
    "URINE",
    "Urine routine examination",
    "Clinical pathology",
    "Urine",
    [
      text("Appearance", "Clear"),
      text("Colour", "Yellow"),
      text("Protein"),
      text("Glucose"),
      text("Ketones"),
      text("Blood"),
      text("Nitrite"),
      text("Leukocyte esterase"),
      text(
        "Microscopy",
        "No abnormal findings; apply local microscopy criteria",
      ),
    ],
    [CATALOGUE_SOURCES.urine],
  ),
  test(
    "STOOL",
    "Stool routine examination",
    "Clinical pathology",
    "Stool",
    [
      text("Colour", "Brown"),
      text("Consistency", "Formed"),
      text("Occult blood"),
      text("Ova and parasites", "Not seen"),
      text("Microscopy", "Apply locally validated microscopy criteria"),
    ],
    [CATALOGUE_SOURCES.stool],
  ),
  test(
    "WIDAL",
    "Widal agglutination titres",
    "Serology",
    "Serum",
    ["S. Typhi O", "S. Typhi H", "S. Paratyphi AH", "S. Paratyphi BH"].map(
      (name) =>
        text(
          name,
          "Local cut-off required",
          "No universal normal titre. Validate the kit and local baseline; serology alone does not establish acute infection.",
        ),
    ),
    [CATALOGUE_SOURCES.widal],
  ),
  test("HBSAG", "Hepatitis B surface antigen", "Serology", "Serum", [text("HBsAg", "Nonreactive")], ["https://www.cdc.gov/hepatitis-b/hcp/diagnosis-testing/index.html"]),
  test(
    "MALARIA",
    "Malaria parasite examination",
    "Haematology",
    "EDTA blood",
    [
      text(
        "Malaria parasites",
        "Not seen",
        "A negative result does not exclude low parasitaemia. Follow the laboratory repeat-testing protocol.",
      ),
    ],
    [CATALOGUE_SOURCES.malaria],
  ),
  ...(["NS1", "IGG", "IGM"] as const).map((marker) =>
    test(
      `DENGUE_${marker}`,
      `Dengue ${marker === "NS1" ? "NS1 antigen" : marker === "IGG" ? "IgG antibody" : "IgM antibody"}`,
      "Serology",
      "Serum",
      [
        text(
          `Dengue ${marker}`,
          "Negative",
          marker === "IGG"
            ? "A single IgG result does not diagnose acute dengue. Interpret using the kit and clinical history."
            : "Interpret with symptom timing and the locally validated kit; a negative result may not exclude infection.",
        ),
      ],
      [CATALOGUE_SOURCES.dengue],
    ),
  ),
  test(
    "CRP",
    "C-reactive protein",
    "Serology",
    "Serum",
    [numeric("CRP", "mg/dL", null, "0.5")],
    [CATALOGUE_SOURCES.crp],
  ),
  test(
    "RA",
    "Rheumatoid factor",
    "Serology",
    "Serum",
    [numeric("Rheumatoid factor", "IU/mL", null, "14")],
    [CATALOGUE_SOURCES.rf],
  ),
  test(
    "ASO",
    "Antistreptolysin O",
    "Serology",
    "Serum",
    [
      numeric("ASO", "IU/mL", "0", "330", {
        ranges: [
          range("0", "200", "any", 0, 729),
          range("0", "240", "any", 730, 4744),
          range("0", "330", "any", 4745, END),
        ],
      }),
    ],
    [CATALOGUE_SOURCES.aso],
  ),
  test("URIC_ACID", "Uric acid", "Biochemistry", "Serum", [
    numeric("Uric acid", "mg/dL", "3.0", "8.2"),
  ]),
  test("CALCIUM", "Calcium — total", "Biochemistry", "Serum", [
    numeric("Calcium", "mg/dL", "8.4", "10.2"),
  ]),
  test("ELECTROLYTES", "Electrolytes", "Biochemistry", "Serum", [
    numeric("Sodium", "mmol/L", "136", "146"),
    numeric("Potassium", "mmol/L", "3.5", "5.0"),
    numeric("Chloride", "mmol/L", "95", "105"),
    numeric("Bicarbonate", "mmol/L", "22", "28"),
  ]),
  test(
    "VIT_D",
    "Vitamin D (25-hydroxy)",
    "Biochemistry",
    "Serum",
    [
      numeric("Vitamin D (25-OH)", "ng/mL", "20.1", "50", {
        interpretation:
          "Assay and population-specific interpretive interval; validate locally.",
      }),
    ],
    [CATALOGUE_SOURCES.vitaminD],
  ),
  test(
    "VIT_B12",
    "Vitamin B12",
    "Biochemistry",
    "Serum",
    [numeric("Vitamin B12", "pg/mL", "232", "1245")],
    [CATALOGUE_SOURCES.b12],
  ),
  test(
    "SEMEN",
    "Semen analysis",
    "Clinical pathology",
    "Semen",
    [
      numeric("Volume", "mL", "1.4", null),
      numeric("Sperm concentration", "million/mL", "16", null),
      numeric("Total sperm number", "million/ejaculate", "39", null),
      numeric("Progressive motility", "%", "30", null),
      numeric("Total motility", "%", "42", null),
      numeric("Vitality", "%", "54", null),
      numeric("Normal morphology", "%", "4", null),
      text("Appearance", "Laboratory assessment"),
      text(
        "Comments",
        "Interpret all findings together; individual limits do not diagnose infertility",
      ),
    ],
    [CATALOGUE_SOURCES.semen],
  ),
];
