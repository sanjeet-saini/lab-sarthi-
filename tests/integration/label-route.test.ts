import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { createTestDatabase, type TestDatabase } from "../helpers/pglite";
import { withPlatform } from "../../src/server/db/tenant";
import {
  labs,
  patients,
  tests,
  invoices,
  invoiceItems,
  cases,
  samples,
} from "../../src/server/db/schema";
import { GET } from "../../src/app/api/print/label/[sampleId]/route";
import { eq } from "drizzle-orm";
vi.mock("../../src/server/auth/session", () => ({
  requireLabPermission: async () => ({
    lab: { id: "ab700000-0000-4000-8000-000000000001" },
  }),
}));
let database: TestDatabase;
let sampleId: string;
let invoiceId: string;
beforeAll(async () => {
  database = await createTestDatabase();
  await withPlatform(async (tx) => {
    const [lab] = await tx
      .insert(labs)
      .values({
        id: "ab700000-0000-4000-8000-000000000001",
        name: "Label laboratory",
      })
      .returning();
    const [patient] = await tx
      .insert(patients)
      .values({
        labId: lab.id,
        name: "Sample Patient",
        gender: "M",
        ageDays: 100,
      })
      .returning();
    const [test] = await tx
      .insert(tests)
      .values({
        labId: lab.id,
        name: "Complete blood count with differential",
        code: "CBC",
        sampleType: "EDTA blood",
      })
      .returning();
    const [invoice] = await tx
      .insert(invoices)
      .values({
        labId: lab.id,
        patientId: patient.id,
        number: "LB/26-27/000001",
        idempotencyKey: "label-route",
      })
      .returning();
    invoiceId = invoice.id;
    await tx
      .insert(invoiceItems)
      .values({
        labId: lab.id,
        invoiceId: invoice.id,
        testId: test.id,
        name: test.name,
        sampleType: test.sampleType,
      });
    const [visit] = await tx
      .insert(cases)
      .values({
        labId: lab.id,
        invoiceId: invoice.id,
        patientId: patient.id,
        stage: "results_entry",
      })
      .returning();
    const [sample] = await tx
      .insert(samples)
      .values({
        labId: lab.id,
        caseId: visit.id,
        sampleType: test.sampleType,
        status: "collected",
        accession: "261117-0001",
      })
      .returning();
    sampleId = sample.id;
  });
});
afterAll(async () => database?.close());
it("barcode label prints compact test codes rather than long test names", async () => {
  const response = await GET(
    new NextRequest("https://app.labsarthi.in/api/print/label/" + sampleId),
    { params: Promise.resolve({ sampleId }) },
  );
  expect(response.status).toBe(200);
  const html = await response.text();
  expect(html).toContain("CBC");
  expect(html).not.toContain("Complete blood count with differential");
});
it("cancelled receipt retains the original test lines for billing history", async () => {
  await withPlatform(async (tx) => {
    await tx
      .update(invoices)
      .set({ status: "cancelled" })
      .where(eq(invoices.id, invoiceId));
    await tx
      .update(invoiceItems)
      .set({ cancelled: true })
      .where(eq(invoiceItems.invoiceId, invoiceId));
  });
  const { GET: receipt } =
    await import("../../src/app/api/print/receipt/[invoiceId]/route");
  const response = await receipt(
    new NextRequest("https://app.labsarthi.in/api/print/receipt/" + invoiceId),
    { params: Promise.resolve({ invoiceId }) },
  );
  expect(response.status).toBe(200);
  const html = await response.text();
  expect(html).toContain("Cancelled invoice");
  expect(html).toContain("Complete blood count with differential");
});

it.each(["not-an-id","aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"])("unknown sample %s returns 404",async sampleId=>{
  expect((await GET(new NextRequest("https://example.test/api/print/label/"+sampleId),{params:Promise.resolve({sampleId})})).status).toBe(404);
});
