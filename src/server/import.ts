import { parse } from "csv-parse/sync";
import { readWorksheet } from "./import-xlsx";
import { createHash } from "node:crypto";
import { sql, eq } from "drizzle-orm";
import { patients, doctors, tests, auditLog } from "./db/schema";
import { withLab } from "./db/tenant";
import { authorizeLab } from "./billing/context";
import { PublicError } from "./http-error";
import { normalizeIndianMobile } from "../lib/phone";
import { parsePaise } from "../lib/money";
import { importFields, type ImportKind } from "../lib/import-fields";

export const MAX_BYTES = 20 * 1024 * 1024,
  MAX_ROWS = 50000;
export async function readImport(file: File) {
  if (!file.size || file.size > MAX_BYTES)
    throw new PublicError("Choose a file of up to 20 MB.");
  const bytes = Buffer.from(await file.arrayBuffer());
  const rows: { number: number; cells: string[] }[] = [];
  function add(number: number, values: unknown[]) {
    if (values.length > 100) throw new PublicError("Use at most 100 columns.");
    const cells = values.map((v) => String(v ?? "").trim());
    if (cells.some((v) => v.length > 4000))
      throw new PublicError("A cell exceeds 4,000 characters.");
    if (!cells.some(Boolean)) return;
    if (rows.length >= MAX_ROWS + 1)
      throw new PublicError("Use at most 50,000 data rows.");
    rows.push({ number, cells });
  }
  if (/\.csv$/i.test(file.name)) {
    try {
      parse(bytes, {
        bom: true,
        skip_empty_lines: true,
        relax_column_count: true,
        max_record_size: 100000,
        on_record: (r: string[], ctx: { lines: number }) => {
          add(ctx.lines, r);
          return null;
        },
      });
    } catch (e) {
      if (e instanceof PublicError) throw e;
      throw new PublicError(
        "The CSV could not be read. Check quotes and commas.",
      );
    }
  } else if (/\.xlsx$/i.test(file.name)) {
    try {
      await readWorksheet(bytes, add);
    } catch (e) {
      if (e instanceof PublicError) throw e;
      throw new PublicError("Choose a readable XLSX workbook.");
    }
  } else throw new PublicError("Choose an XLSX or CSV file.");
  const header = rows.shift();
  if (!header || !rows.length)
    throw new PublicError("Include a header and at least one data row.");
  return { headers: header.cells, rows };
}
type Sheet = Awaited<ReturnType<typeof readImport>>;
export async function importSheet(
  labId: string,
  userId: string,
  kind: ImportKind,
  sheet: Sheet,
  map: Record<string, number>,
  commit: boolean,
) {
  const fields = importFields[kind];
  for (const k of [
    "name",
    ...(kind === "patients"
      ? ["years", "gender"]
      : kind === "tests"
        ? ["rate"]
        : []),
  ]) {
    if (
      !Number.isInteger(map[k]) ||
      map[k] < 0 ||
      map[k] >= sheet.headers.length
    )
      throw new PublicError("Map the " + k + " column.");
  }
  return withLab(labId, async (tx) => {
    await authorizeLab(tx, labId, userId, "settings.manage");
    await authorizeLab(
      tx,
      labId,
      userId,
      kind === "patients"
        ? "patients.register"
        : kind === "doctors"
          ? "doctors.manage"
          : "tests.manage",
    );
    if (commit)
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${labId + kind},0))`,
      );
    const seen = new Set<string>(),
      key = (s: string) => s.trim().toLowerCase();
    if (kind === "patients")
      for (const r of await tx
        .select({ name: patients.name, phone: patients.phone })
        .from(patients)
        .where(eq(patients.labId, labId)))
        seen.add(key(r.name) + "|" + (r.phone ?? ""));
    if (kind === "doctors")
      for (const r of await tx
        .select({ name: doctors.name, reg: doctors.registration })
        .from(doctors)
        .where(eq(doctors.labId, labId))) {
        seen.add("n:" + key(r.name));
        if (r.reg) seen.add("r:" + key(r.reg));
      }
    if (kind === "tests")
      for (const r of await tx
        .select({ name: tests.name, code: tests.code })
        .from(tests)
        .where(eq(tests.labId, labId))) {
        seen.add("n:" + key(r.name));
        seen.add("c:" + key(r.code));
      }
    const errors: { row: number; name: string; error: string }[] = [],
      preview: {
        row: number;
        name: string;
        values: Record<string, string>;
        error: string;
      }[] = [];
    let valid = 0;
    for (let start = 0; start < sheet.rows.length; start += 250) {
      const pp: (typeof patients.$inferInsert)[] = [],
        dd: (typeof doctors.$inferInsert)[] = [],
        tt: (typeof tests.$inferInsert)[] = [];
      for (const { number, cells } of sheet.rows.slice(start, start + 250)) {
        const v: Record<string, string> = Object.fromEntries(
            fields.map((k) => [k, cells[map[k]] ?? ""]),
          ),
          name = v.name;
        let error = "";
        try {
          if (!name || name.length > 160)
            throw Error("Enter a name of up to 160 characters.");
          const phone = v.phone ? normalizeIndianMobile(v.phone) : null;
          if (v.phone && !phone) throw Error("Invalid Indian mobile number.");
          if (
            v.email &&
            (v.email.length > 254 ||
              !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email))
          )
            throw Error("Invalid email.");
          const keys: string[] = [];
          if (kind === "patients") {
            keys.push(key(name) + "|" + (phone ?? ""));
            const gender = (
              {
                male: "M",
                female: "F",
                other: "O",
                m: "M",
                f: "F",
                o: "O",
              } as Record<string, string>
            )[key(v.gender)];
            if (!gender || !/^\d{1,3}$/.test(v.years) || Number(v.years) > 150)
              throw Error("Enter M/F/O and an age from 0 to 150 years.");
            if (!seen.has(keys[0]))
              pp.push({
                labId,
                name,
                gender,
                salutation:
                  gender === "F" ? "Ms" : gender === "M" ? "Mr" : "Mx",
                ageDays: Number(v.years) * 365,
                phone,
                email: v.email || null,
                address: v.address || null,
              });
          } else if (kind === "doctors") {
            keys.push("n:" + key(name));
            if (v.registration) keys.push("r:" + key(v.registration));
            if (!keys.some((k) => seen.has(k)))
              dd.push({
                labId,
                name,
                phone,
                email: v.email || null,
                registration: v.registration || null,
                clinic: v.clinic || null,
                qualification: v.qualification || null,
              });
          } else {
            const code =
              v.code?.toUpperCase() ||
              "IMP-" +
                createHash("sha256")
                  .update(key(name))
                  .digest("hex")
                  .slice(0, 12)
                  .toUpperCase();
            if (!/^[A-Z0-9_-]{1,32}$/.test(code))
              throw Error("Invalid test code.");
            if (v.sampleType.length > 100)
              throw Error("Sample type exceeds 100 characters.");
            if (!/^\d{1,10}(\.\d{1,2})?$/.test(v.rate))
              throw Error("Enter a non-negative rate with up to two decimals.");
            keys.push("n:" + key(name), "c:" + key(code));
            if (!keys.some((k) => seen.has(k)))
              tt.push({
                labId,
                name,
                code,
                sampleType: v.sampleType || "Unspecified",
                pricePaise: parsePaise(v.rate),
              });
          }
          if (keys.some((k) => seen.has(k))) throw Error("Duplicate record.");
          keys.forEach((k) => seen.add(k));
          valid++;
        } catch (e) {
          error = (e as Error).message;
          errors.push({ row: number, name, error });
        }
        if (preview.length < 25)
          preview.push({ row: number, name, values: v, error });
      }
      if (commit) {
        if (pp.length) await tx.insert(patients).values(pp);
        if (dd.length) await tx.insert(doctors).values(dd);
        if (tt.length) await tx.insert(tests).values(tt);
      }
    }
    if (commit)
      await tx.insert(auditLog).values({
        labId,
        userId,
        entityId: labId,
        action: "records.imported",
        details: { kind, inserted: valid, skipped: errors.length },
      });
    return { valid, invalid: errors.length, preview, errors };
  });
}
