import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDatabase, type TestDatabase } from "../helpers/pglite";
import {
  auditLog,
  cases,
  invoices,
  labs,
  patients,
  reports,
  rolePermissions,
  users,
} from "../../src/server/db/schema";
import { withLab, withPlatform } from "../../src/server/db/tenant";
import {
  saveDoctor,
  savePatient,
  searchRecords,
} from "../../src/server/records";

const LAB_A = "51000000-0000-4000-8000-000000000001";
const LAB_B = "51000000-0000-4000-8000-000000000002";
const OWNER_A = "51000000-0000-4000-8000-000000000003";
const OWNER_B = "51000000-0000-4000-8000-000000000004";
const TECHNICIAN = "51000000-0000-4000-8000-000000000005";
const RECEPTION = "51000000-0000-4000-8000-000000000006";
const PATIENT_A = "51000000-0000-4000-8000-000000000007";
const PATIENT_B = "51000000-0000-4000-8000-000000000008";
const patientInput = {
  name: "Patient created inline",
  gender: "F" as const,
  ageDays: 4200,
  phone: "98765 43210",
  email: "inline-patient@example.in",
  address: "Mathura",
};

describe("patient and doctor records", () => {
  let database: TestDatabase;
  beforeAll(async () => {
    database = await createTestDatabase();
    await withPlatform(async (tx) => {
      await tx.insert(labs).values([
        { id: LAB_A, name: "Records lab A" },
        { id: LAB_B, name: "Records lab B" },
      ]);
      await tx.insert(users).values([
        {
          id: OWNER_A,
          labId: LAB_A,
          labRole: "owner",
          email: "records-owner-a@example.in",
        },
        {
          id: OWNER_B,
          labId: LAB_B,
          labRole: "owner",
          email: "records-owner-b@example.in",
        },
        {
          id: TECHNICIAN,
          labId: LAB_A,
          labRole: "technician",
          email: "records-technician@example.in",
        },
        {
          id: RECEPTION,
          labId: LAB_A,
          labRole: "reception",
          email: "records-reception@example.in",
        },
      ]);
      await tx.insert(patients).values([
        {
          id: PATIENT_A,
          labId: LAB_A,
          name: "Editable patient",
          gender: "M",
          ageDays: 10000,
        },
        {
          id: PATIENT_B,
          labId: LAB_B,
          name: "Private patient B",
          gender: "F",
          ageDays: 10000,
          phone: "+91 9876543210",
          email: "private-b@example.in",
        },
      ]);
      await tx
        .insert(rolePermissions)
        .values({
          labId: LAB_A,
          role: "reception",
          permission: "patients.edit",
          enabled: false,
        });
    });
  });
  afterAll(async () => {
    await database?.close();
  });

  it("inline patient create normalizes mobile and returns the selectable record", async () => {
    const row = await savePatient(LAB_A, patientInput, OWNER_A);
    expect(row).toMatchObject({
      name: patientInput.name,
      phone: "+91 9876543210",
      email: patientInput.email,
      labId: LAB_A,
      gender: "F",
      ageDays: 4200,
    });
    expect(row.id).toBeTruthy();
  });

  it.each([
    { ...patientInput, phone: "5876543210" },
    { ...patientInput, gender: "invalid" as "M" },
    { ...patientInput, ageDays: -1 },
    { ...patientInput, ageDays: 1.5 },
    { ...patientInput, email: "not an email" },
  ])("rejects invalid patient fields before writing", async (input) => {
    const before = await withLab(LAB_A, (tx) => tx.select().from(patients));
    await expect(savePatient(LAB_A, input, OWNER_A)).rejects.toThrow();
    expect(await withLab(LAB_A, (tx) => tx.select().from(patients))).toEqual(
      before,
    );
  });

  it("patient edit records its actor and changed values in the audit log", async () => {
    const row = await savePatient(
      LAB_A,
      { ...patientInput, id: PATIENT_A, name: "Corrected patient name" },
      OWNER_A,
    );
    expect(row.name).toBe("Corrected patient name");
    const events = await withLab(LAB_A, (tx) =>
      tx.select().from(auditLog).where(eq(auditLog.entityId, PATIENT_A)),
    );
    expect(events.at(-1)).toMatchObject({
      action: "patient.edited",
      userId: OWNER_A,
    });
    expect(JSON.stringify(events.at(-1)?.details)).toContain(
      "Corrected patient name",
    );
  });

  it("cannot edit another lab record or use another lab owner as actor", async () => {
    await expect(
      savePatient(LAB_A, { ...patientInput, id: PATIENT_B }, OWNER_A),
    ).rejects.toThrow();
    await expect(savePatient(LAB_A, patientInput, OWNER_B)).rejects.toThrow(
      "Permission denied",
    );
    expect(
      (await withLab(LAB_B, (tx) => tx.select().from(patients)))[0].name,
    ).toBe("Private patient B");
  });

  it("requires register permission for creation and edit permission for updates", async () => {
    await expect(savePatient(LAB_A, patientInput, TECHNICIAN)).rejects.toThrow(
      "Permission denied",
    );
    expect(
      await savePatient(
        LAB_A,
        { ...patientInput, name: "Reception registration" },
        RECEPTION,
      ),
    ).toHaveProperty("id");
    await expect(
      savePatient(LAB_A, { ...patientInput, id: PATIENT_A }, RECEPTION),
    ).rejects.toThrow("Permission denied");
  });

  it("doctor create/edit normalize mobile and require doctors.manage", async () => {
    const doctor = await saveDoctor(
      LAB_A,
      {
        name: "Dr Meera Sharma",
        phone: "09876543211",
        email: "meera@example.in",
        clinic: "Central Clinic",
        qualification: "MD",
        registration: "REG-100",
      },
      OWNER_A,
    );
    expect(doctor).toMatchObject({
      phone: "+91 9876543211",
      clinic: "Central Clinic",
    });
    expect(
      await saveDoctor(
        LAB_A,
        { ...doctor, name: "Dr Meera S Sharma" },
        OWNER_A,
      ),
    ).toMatchObject({ id: doctor.id, name: "Dr Meera S Sharma" });
    await expect(
      saveDoctor(LAB_A, { name: "Forbidden", phone: "5876543210" }, OWNER_A),
    ).rejects.toThrow();
    await expect(
      saveDoctor(LAB_A, { name: "Forbidden" }, TECHNICIAN),
    ).rejects.toThrow("Permission denied");
  });

  it("live record search finds name, email and phone within this lab only", async () => {
    expect(
      await searchRecords(
        LAB_A,
        "patient",
        "inline-patient@example.in",
        OWNER_A,
      ),
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: patientInput.name }),
      ]),
    );
    expect(
      await searchRecords(LAB_A, "patient", "9876543210", OWNER_A),
    ).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: PATIENT_B })]),
    );
    expect(
      await searchRecords(LAB_A, "patient", "Private patient B", OWNER_A),
    ).toEqual([]);
    expect(
      await searchRecords(LAB_A, "doctor", "meera@example.in", OWNER_A),
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "Dr Meera S Sharma",
          clinic: "Central Clinic",
        }),
      ]),
    );
    await expect(searchRecords(LAB_A, "patient", "", OWNER_B)).rejects.toThrow(
      "Permission denied",
    );
  });

  it("approved reports freeze patient edits until amended versioning is available", async () => {
    await withLab(LAB_A, async (tx) => {
      const [invoice] = await tx
        .insert(invoices)
        .values({
          labId: LAB_A,
          patientId: PATIENT_A,
          number: "REC/26-27/000001",
          idempotencyKey: "approved-record-fixture",
        })
        .returning();
      const [caseRow] = await tx
        .insert(cases)
        .values({
          labId: LAB_A,
          invoiceId: invoice.id,
          patientId: PATIENT_A,
          stage: "report_ready",
        })
        .returning();
      await tx
        .insert(reports)
        .values({
          labId: LAB_A,
          caseId: caseRow.id,
          token: "record-freeze-test-token",
          approvedBy: OWNER_A,
        });
    });
    const [before] = await withLab(LAB_A, (tx) =>
      tx.select().from(patients).where(eq(patients.id, PATIENT_A)),
    );
    await expect(
      savePatient(
        LAB_A,
        {
          ...patientInput,
          id: PATIENT_A,
          name: "Must not change approved report identity",
        },
        OWNER_A,
      ),
    ).rejects.toThrow(/approved/i);
    const [after] = await withLab(LAB_A, (tx) =>
      tx.select().from(patients).where(eq(patients.id, PATIENT_A)),
    );
    expect(after).toEqual(before);
  });
});
