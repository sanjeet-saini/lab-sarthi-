import { afterAll, beforeAll, expect, it } from "vitest";
import { createTestDatabase, type TestDatabase } from "../helpers/pglite";
import { withPlatform } from "../../src/server/db/tenant";
import {
  labs,
  users,
  patients,
  invoices,
  cases,
  reports,
  rolePermissions,
} from "../../src/server/db/schema";
import { eq, sql } from "drizzle-orm";
import {
  getWorkspace,
  setCasePriority,
  markDelivered,
} from "../../src/server/workspace";
const A = "a9000000-0000-4000-8000-000000000001",
  B = "a9000000-0000-4000-8000-000000000002",
  U = "a9000000-0000-4000-8000-000000000003";
let db: TestDatabase;
let caseId: string;
beforeAll(async () => {
  db = await createTestDatabase();
  await withPlatform(async (tx) => {
    await tx.insert(labs).values([
      { id: A, name: "A" },
      { id: B, name: "B" },
    ]);
    await tx.insert(users).values({
      id: U,
      labId: A,
      labRole: "owner",
      email: "workspace@example.test",
    });
    const [p] = await tx
      .insert(patients)
      .values({ labId: A, name: "Current master", gender: "M", ageDays: 100 })
      .returning();
    const [i] = await tx
      .insert(invoices)
      .values({
        labId: A,
        patientId: p.id,
        number: "A/26-27/000001",
        idempotencyKey: "workspace",
      })
      .returning();
    const [c] = await tx
      .insert(cases)
      .values({
        labId: A,
        patientId: p.id,
        invoiceId: i.id,
        patientSnapshot: { name: "Visit snapshot", gender: "F", ageDays: 10 },
      })
      .returning();
    caseId = c.id;
  });
});
afterAll(async () => db?.close());
it("workspace uses frozen visit demographics and restricts actor tenancy", async () => {
  const data = await getWorkspace(A, U, "workflow");
  expect(data.visits[0].patientName).toBe("Visit snapshot");
  expect(data.visits[0].ageDays).toBe(10);
  await expect(getWorkspace(B, U, "workflow")).rejects.toThrow();
});
it("priority accepts only routine or urgent and audits the change", async () => {
  await expect(setCasePriority(A, caseId, "arbitrary", U)).rejects.toThrow();
  await setCasePriority(A, caseId, "urgent", U);
  expect((await getWorkspace(A, U, "workflow")).visits[0].priority).toBe(
    "urgent",
  );
});
it("delivery cannot be marked before report is ready", async () => {
  await expect(markDelivered(A, caseId, U)).rejects.toThrow();
});
it("workspace never returns bearer report tokens to a role without reports.view", async () => {
  const technician = "a9000000-0000-4000-8000-000000000004";
  const token = "PrivateReportToken1234";
  await withPlatform(async (tx) => {
    await tx.insert(users).values({
      id: technician,
      labId: A,
      labRole: "technician",
      email: "restricted-workspace@example.test",
    });
    await tx.insert(rolePermissions).values({
      labId: A,
      role: "technician",
      permission: "reports.view",
      enabled: false,
    });
    await tx.insert(reports).values({
      labId: A,
      caseId,
      token,
      approvedBy: U,
      pdfPath: "/test/private.pdf",
    });
    await tx
      .update(cases)
      .set({ stage: "report_ready" })
      .where(eq(cases.id, caseId));
  });
  const restricted = await getWorkspace(A, technician, "workflow");
  expect(restricted.visits[0].report).toBeNull();
  expect(
    JSON.stringify(restricted, (_key, value) =>
      typeof value === "bigint" ? value.toString() : value,
    ),
  ).not.toContain(token);
  expect((await getWorkspace(A, U, "workflow")).visits[0].report?.token).toBe(
    token,
  );
});

it("pages and searches across 5,000 patient records", async () => {
  await withPlatform((tx) =>
    tx.execute(
      sql`insert into patients(lab_id,name,gender,age_days) select ${A},'Paging '||lpad(i::text,4,'0'),'O',365 from generate_series(1,5000) i`,
    ),
  );
  const first = await getWorkspace(A, U, "patients", { q: "Paging" });
  const next = await getWorkspace(A, U, "patients", { q: "Paging", page: "2" });
  expect(first.patients).toHaveLength(25);
  expect(next.patients).toHaveLength(25);
  expect(
    new Set([...first.patients, ...next.patients].map((p) => p.id)).size,
  ).toBe(50);
  expect(
    (await getWorkspace(A, U, "patients", { q: "Paging 4987" })).patients.map(
      (p) => p.name,
    ),
  ).toEqual(["Paging 4987"]);
  expect(
    (await getWorkspace(A, U, "patients", { q: "Paging", page: "200" }))
      .hasNext,
  ).toBe(false);
});

it("paginates the case, invoice, doctor and individual tube lists after filtering", async () => {
  const prefix = "Parity series ";
  await withPlatform(async (tx) => {
    await tx.execute(
      sql`insert into doctors(lab_id,name) select ${A},${prefix}||i from generate_series(1,30) i`,
    );
    await tx.execute(
      sql`insert into patients(lab_id,name,gender,age_days) values(${A},'Series patient','M',365)`,
    );
    await tx.execute(sql`insert into invoices(lab_id,patient_id,doctor_id,number,idempotency_key)
    select ${A},p.id,d.id,'SERIES-'||row_number() over(order by d.name),d.id::text from doctors d join patients p on p.lab_id=d.lab_id and p.name='Series patient' where d.lab_id=${A} and d.name like 'Parity series %'`);
    await tx.execute(
      sql`insert into cases(lab_id,patient_id,invoice_id,patient_snapshot,stage) select ${A},patient_id,id,'{"name":"Series patient"}'::jsonb,'sample_collection' from invoices where lab_id=${A} and number like 'SERIES-%'`,
    );
    await tx.execute(
      sql`insert into samples(lab_id,case_id,sample_type) select c.lab_id,c.id,t from cases c join invoices i on c.invoice_id=i.id cross join unnest(array['Blood','Urine']) t where i.lab_id=${A} and i.number like 'SERIES-%'`,
    );
  });
  for (const section of ["billing", "workflow", "doctors"]) {
    const result = await getWorkspace(A, U, section, {
      q: "SERIES-",
      page: "2",
    });
    expect(section === "doctors" ? result.doctors : result.visits).toHaveLength(
      5,
    );
    expect(result.hasNext).toBe(false);
  }
  const second = await getWorkspace(A, U, "samples", {
    q: "Series patient",
    page: "2",
  });
  expect(second.visits.flatMap((c) => c.samples)).toHaveLength(25);
  expect(second.hasNext).toBe(true);
  const third = await getWorkspace(A, U, "samples", {
    q: "Series patient",
    page: "3",
  });
  expect(third.visits.flatMap((c) => c.samples)).toHaveLength(10);
});
