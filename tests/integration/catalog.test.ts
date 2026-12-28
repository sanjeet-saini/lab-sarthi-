import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {readFile} from "node:fs/promises";
import { and, eq, sql } from "drizzle-orm";
import { createTestDatabase, type TestDatabase } from "../helpers/pglite";
import {
  labs,
  labSettings,
  parameterRanges,
  testParameters,
  tests,
  users,
} from "../../src/server/db/schema";
import { withLab, withPlatform } from "../../src/server/db/tenant";
import { MASTER_TESTS } from "../../src/server/catalog/master-tests";
import { seedLabTests } from "../../src/server/catalog/seed";
import {
  acknowledgeRanges,
  getCatalog,
  importResultTypes,
  saveCategory,
  saveParameter,
  saveTest,
} from "../../src/server/catalog/service";

const LAB_A = "60000000-0000-4000-8000-000000000001";
const LAB_B = "60000000-0000-4000-8000-000000000002";
const OWNER_A = "60000000-0000-4000-8000-000000000003";
const OWNER_B = "60000000-0000-4000-8000-000000000004";
const RECEPTION = "60000000-0000-4000-8000-000000000005";

describe("independent lab test catalogues", () => {
  let database: TestDatabase;
  beforeAll(async () => {
    database = await createTestDatabase();
    await withPlatform(async (tx) => {
      await tx.insert(labs).values([
        { id: LAB_A, name: "Catalogue A" },
        { id: LAB_B, name: "Catalogue B" },
      ]);
      await tx.insert(labSettings).values([{ labId: LAB_A }, { labId: LAB_B }]);
      await tx.insert(users).values([
        {
          id: OWNER_A,
          email: "catalog-a@example.in",
          labId: LAB_A,
          labRole: "owner",
        },
        {
          id: OWNER_B,
          email: "catalog-b@example.in",
          labId: LAB_B,
          labRole: "owner",
        },
        {
          id: RECEPTION,
          email: "catalog-reception@example.in",
          labId: LAB_A,
          labRole: "reception",
        },
      ]);
      await seedLabTests(tx, LAB_A);
      await seedLabTests(tx, LAB_B);
    });
  });
  afterAll(async () => {
    await database?.close();
  });

  it("seed creates CBC with Hb param unit g/dL and M/F adult ranges plus infant band", async () => {
    const catalogue = await getCatalog(LAB_A, OWNER_A);
    const cbc = catalogue.tests.find((test) => test.code === "CBC")!;
    expect(cbc).toBeTruthy();
    const hb = catalogue.parameters.find(
      (parameter) => parameter.testId === cbc.id && parameter.name === "Hb",
    )!;
    expect(hb.unit).toBe("g/dL");
    const ranges = catalogue.ranges.filter(
      (range) => range.parameterId === hb.id,
    );
    expect(
      ranges.some(
        (range) => range.gender === "M" && range.ageMinDays >= 18 * 365,
      ),
    ).toBe(true);
    expect(
      ranges.some(
        (range) => range.gender === "F" && range.ageMinDays >= 18 * 365,
      ),
    ).toBe(true);
    expect(ranges).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          ageMinDays: 0,
          ageMaxDays: 30,
          low: "13.4",
          high: "19.9",
        }),
      ]),
    );
  });

  it("imports mapped result types atomically and only for the selected lab", async () => {
    const row = {code:"WIDAL",name:"S. Typhi O",resultType:"text"};
    const kind = async (lab:string,owner:string) => (await getCatalog(lab,owner)).parameters.find(p=>p.name===row.name)?.resultType;
    await expect(importResultTypes(LAB_A,[row,{...row,name:"Missing"}],OWNER_A)).rejects.toThrow(/row 3/);
    expect(await kind(LAB_A,OWNER_A)).toBe("mixed");
    await importResultTypes(LAB_A,[row],OWNER_A);
    expect(await kind(LAB_A,OWNER_A)).toBe("text");
    expect(await kind(LAB_B,OWNER_B)).toBe("mixed");
  });

  it("0015 fills untouched open limits but preserves audited edits, including an explicitly open upper limit", async()=>{
    const migration=await readFile("src/server/db/migrations/0015_possible_limits_upper.sql","utf8");
    await withPlatform(async tx=>{
      await tx.execute(sql`update test_parameters set possible_min=0,possible_max=null,validation_edited=false where name='ALT' and lab_id in (${LAB_A},${LAB_B})`);
      await tx.execute(sql`insert into audit_log(lab_id,user_id,action,entity_id) select lab_id,${OWNER_B}::uuid,'parameter.updated',id::text from test_parameters where lab_id=${LAB_B} and name='ALT'`);
    });
    // Production executes each migration as a transaction under the migration role.
    await database.pg.exec("RESET ROLE");
    try {await database.pg.exec(migration);await database.pg.exec(migration);}
    finally {await database.pg.exec("SET ROLE app_user");}
    expect((await getCatalog(LAB_A,OWNER_A)).parameters.find(p=>p.name==="ALT")?.possibleMax).toBe("10000");
    expect((await getCatalog(LAB_B,OWNER_B)).parameters.find(p=>p.name==="ALT")?.possibleMax).toBeNull();
  });

  it("master catalogue covers every phase1 test and contains editable sourced defaults", () => {
    const codes = MASTER_TESTS.map((test) => test.code);
    for (const code of [
      "CBC",
      "ESR",
      "BLOOD_GROUP",
      "GLU_F",
      "GLU_PP",
      "GLU_R",
      "HBA1C",
      "LFT",
      "KFT",
      "LIPID",
      "THYROID",
      "URINE",
      "STOOL",
      "WIDAL",
      "MALARIA",
      "DENGUE_NS1",
      "DENGUE_IGG",
      "DENGUE_IGM",
      "CRP",
      "RA",
      "ASO",
      "URIC_ACID",
      "CALCIUM",
      "ELECTROLYTES",
      "VIT_D",
      "VIT_B12",
      "SEMEN",
    ])
      expect(codes).toContain(code);
    expect(new Set(codes).size).toBe(codes.length);
    expect(
      MASTER_TESTS.some((test) => /confirm locally/i.test(test.method)),
    ).toBe(false);
    expect(
      MASTER_TESTS.every(
        (test) =>
          test.parameters.length > 0 &&
          test.sources.every((source) => source.startsWith("https://")),
      ),
    ).toBe(true);
  });

  it("lab A editing price does not change lab B", async () => {
    const [cbcA] = await withLab(LAB_A, (tx) =>
      tx.select().from(tests).where(eq(tests.code, "CBC")),
    );
    const [cbcB] = await withLab(LAB_B, (tx) =>
      tx.select().from(tests).where(eq(tests.code, "CBC")),
    );
    await saveTest(LAB_A, { ...cbcA, pricePaise: 25000n }, OWNER_A);
    const [updatedA] = await withLab(LAB_A, (tx) =>
      tx.select().from(tests).where(eq(tests.id, cbcA.id)),
    );
    const [unchangedB] = await withLab(LAB_B, (tx) =>
      tx.select().from(tests).where(eq(tests.id, cbcB.id)),
    );
    expect(updatedA.pricePaise).toBe(25000n);
    expect(unchangedB.pricePaise).toBe(cbcB.pricePaise);
  });

  it("seeding is idempotent and never overwrites the lab price", async () => {
    const before = await withLab(LAB_A, (tx) => tx.select().from(tests));
    expect(await withLab(LAB_A, (tx) => seedLabTests(tx, LAB_A))).toBe(0);
    const after = await withLab(LAB_A, (tx) => tx.select().from(tests));
    expect(after).toHaveLength(before.length);
    expect(after.find((test) => test.code === "CBC")?.pricePaise).toBe(25000n);
  });

  it("supports category, test, parameter and range creation with audit-safe validation", async () => {
    const category = await saveCategory(
      LAB_A,
      { name: "Custom chemistry" },
      OWNER_A,
    );
    const test = await saveTest(
      LAB_A,
      {
        name: "Custom analyte",
        code: "CUSTOM",
        notes: "Read with clinical history.\nFinding | Context", referenceSource: "Example intervals",
        categoryId: category.id,
        sampleType: "Serum",
        pricePaise: 10000n,
        tatHours: 24,
      },
      OWNER_A,
    );
    const parameter = await saveParameter(
      LAB_A,
      test.id,
      {
        method: "Photometry", reportRange: "Male: 1–5\nFemale: 1–5",
        name: "Custom result",
        unit: "mg/dL",
        decimals: 2,
        kind: "numeric",
        ranges: [
          {
            gender: "any",
            ageMinDays: 0,
            ageMaxDays: 73000,
            low: "1",
            high: "5",
            critLow: "0.5",
            critHigh: "10",
          },
        ],
      },
      OWNER_A,
    );
    expect(test.referenceSource).toBe("Example intervals");
    expect(test.notes).toContain("Finding | Context");
    expect(parameter).toMatchObject({ testId: test.id, unit: "mg/dL", method:"Photometry", reportRange:"Male: 1–5\nFemale: 1–5" });
    expect(
      await withLab(LAB_A, (tx) =>
        tx
          .select()
          .from(parameterRanges)
          .where(eq(parameterRanges.parameterId, parameter.id)),
      ),
    ).toHaveLength(1);
    await expect(
      saveParameter(
        LAB_A,
        test.id,
        {
          id: parameter.id,
          name: "Custom result",
          unit: "mg/dL",
          decimals: 2,
          kind: "numeric",
          ranges: [
            {
              gender: "any",
              ageMinDays: 0,
              ageMaxDays: 73000,
              low: "10",
              high: "1",
            },
          ],
        },
        OWNER_A,
      ),
    ).rejects.toThrow();
    const [preserved] = await withLab(LAB_A, (tx) =>
      tx
        .select()
        .from(parameterRanges)
        .where(eq(parameterRanges.parameterId, parameter.id)),
    );
    expect(preserved).toMatchObject({ low: "1", high: "5" });
  });

  it("rejects cross-lab catalogue references and reception cannot edit tests", async () => {
    const [foreignTest] = await withLab(LAB_B, (tx) => tx.select().from(tests));
    await expect(
      saveTest(LAB_A, { ...foreignTest, pricePaise: 1n }, OWNER_A),
    ).rejects.toThrow();
    await expect(
      saveTest(
        LAB_A,
        {
          name: "Forbidden",
          code: "FORBIDDEN",
          sampleType: "Serum",
          pricePaise: 1n,
        },
        RECEPTION,
      ),
    ).rejects.toThrow();
    await expect(
      saveParameter(
        LAB_A,
        foreignTest.id,
        { name: "Forbidden", unit: "", decimals: 0, kind: "text", ranges: [] },
        OWNER_A,
      ),
    ).rejects.toThrow();
    const leaked = await withLab(LAB_A, (tx) =>
      tx
        .select()
        .from(testParameters)
        .where(
          and(
            eq(testParameters.testId, foreignTest.id),
            eq(testParameters.labId, LAB_A),
          ),
        ),
    );
    expect(leaked).toEqual([]);
  });

  it("reference-range notice is initially visible and acknowledgment is per lab", async () => {
    expect((await getCatalog(LAB_A, OWNER_A)).rangesAcknowledged).toBe(false);
    await acknowledgeRanges(LAB_A, OWNER_A);
    expect((await getCatalog(LAB_A, OWNER_A)).rangesAcknowledged).toBe(true);
    expect((await getCatalog(LAB_B, OWNER_B)).rangesAcknowledged).toBe(false);
  });
});
