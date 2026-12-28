import { afterAll, beforeAll, expect, it } from "vitest";
import Excel from "exceljs";
import { randomUUID } from "node:crypto";
import { readImport, importSheet, MAX_BYTES } from "../../src/server/import";
import { withPlatform, withLab } from "../../src/server/db/tenant";
import { labs, users, tests, doctors } from "../../src/server/db/schema";
import { createTestDatabase, type TestDatabase } from "../helpers/pglite";
const lab = randomUUID(),
  other = randomUUID(),
  actor = randomUUID();
let db: TestDatabase;
beforeAll(async () => {
  db = await createTestDatabase();
  await withPlatform(async (tx) => {
    await tx.insert(labs).values([
      { id: lab, name: "Import A" },
      { id: other, name: "Import B" },
    ]);
    await tx
      .insert(users)
      .values({
        id: actor,
        email: "import@example.test",
        labId: lab,
        labRole: "owner",
      });
  });
});
afterAll(async () => db?.close());
it("reads XLSX, maps reordered fields, imports exact rates and skips duplicate code or name", async () => {
  const wb = new Excel.Workbook(),
    sheet = wb.addWorksheet("Old tests");
  sheet.addRows([
    ["rate", "name", "code", "sample"],
    ["80.05", "Legacy CBC", "LEG", "Blood"],
    ["0", "Different", "leg", "Blood"],
    ["20", "Legacy CBC", "ALT", "Serum"],
    ["4.567", "Bad", "BAD", "Serum"],
  ]);
  const file = new File(
    [new Uint8Array(await wb.xlsx.writeBuffer())],
    "tests.xlsx",
  );
  const table = await readImport(file),
    map = { name: 1, rate: 0, code: 2, sampleType: 3 };
  const preview = await importSheet(lab, actor, "tests", table, map, false);
  expect(preview).toMatchObject({ valid: 1, invalid: 3 });
  expect(await withLab(lab, (tx) => tx.select().from(tests))).toHaveLength(0);
  await importSheet(lab, actor, "tests", table, map, true);
  expect(
    (await withLab(lab, (tx) => tx.select().from(tests)))[0],
  ).toMatchObject({ code: "LEG", pricePaise: 8005n });
  expect((await importSheet(lab, actor, "tests", table, map, true)).valid).toBe(
    0,
  );
  await expect(
    importSheet(other, actor, "tests", table, map, true),
  ).rejects.toMatchObject({ status: 403 });
});
it("reads inline XLSX strings and follows the first worksheet relationship", async () => {
  const { default: Zip } = await import("jszip"),
    zip = new Zip();
  zip.file(
    "xl/workbook.xml",
    '<workbook xmlns:r="urn:r"><sheets><sheet name="Imported" r:id="second"/></sheets></workbook>',
  );
  zip.file(
    "xl/_rels/workbook.xml.rels",
    '<Relationships><Relationship Id="second" Type="urn:rel/worksheet" Target="/xl/worksheets/sheet2.xml"/></Relationships>',
  );
  zip.file("xl/worksheets/sheet1.xml", "ignored");
  zip.file(
    "xl/worksheets/sheet2.xml",
    '<worksheet><sheetData><row r="1"><c t="inlineStr" r="A1"><is><t>Name</t></is></c></row><row r="4"><c t="inlineStr" r="A4"><is><r><t>Old </t></r><r><t>Test</t></r></is></c></row></sheetData></worksheet>',
  );
  const parsed = await readImport(
    new File([await zip.generateAsync({ type: "arraybuffer" })], "inline.xlsx"),
  );
  expect(parsed.rows).toEqual([{ number: 4, cells: ["Old Test"] }]);
});
it("deduplicates doctors by registration or name, including quoted CSV fields", async () => {
  const table = await readImport(
    new File(
      [
        'Doctor,Reg,Phone\n"Example, MD",AB12,9876543210\nOther,ab12,\n"Example, MD",CD34,\nInvalid,XY,123\n,ZZ,',
      ],
      "doctors.csv",
    ),
  );
  const r = await importSheet(
    lab,
    actor,
    "doctors",
    table,
    { name: 0, registration: 1, phone: 2 },
    true,
  );
  expect(r).toMatchObject({ valid: 1, invalid: 4 });
  expect(await withLab(lab, (tx) => tx.select().from(doctors))).toHaveLength(1);
});
it("enforces file size and data row limits before a write", async () => {
  await expect(
    readImport(new File([new Uint8Array(MAX_BYTES + 1)], "big.csv")),
  ).rejects.toThrow(/20 MB/);
  await expect(
    readImport(new File(["Name\n" + "Example\n".repeat(50001)], "many.csv")),
  ).rejects.toThrow(/50,000/);
});
