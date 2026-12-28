import {currentPatientAge} from "../lib/patient-age";
import { and, eq, ilike, or } from "drizzle-orm";
import { normalizeIndianMobile } from "../lib/phone";
import {
  auditLog,
  cases,
  doctors,
  labs,
  patients,
  reports,
  tests,
  users,
} from "./db/schema";
import { withLab, type Tx } from "./db/tenant";
import {
  AuthError,
  requirePermissionForUser,
  type Permission,
} from "./auth/permissions";
import { PublicError } from "./http-error";

type CommonRecordInput = {
  id?: string;
  name: string;
  phone?: string | null;
  email?: string | null;
};
export type PatientRecordInput = CommonRecordInput & {
  salutation?: string;
  gender: "M" | "F" | "O";
  ageDays: number;
  address?: string | null;
};
export type DoctorRecordInput = CommonRecordInput & {
  clinic?: string | null;
  qualification?: string | null;
  registration?: string | null;
};
export type RecordKind = "patient" | "doctor" | "test";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function optionalText(
  value: string | null | undefined,
  label: string,
  max: number,
): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string")
    throw new PublicError(`Enter a valid ${label.toLowerCase()}`);
  const normalized = value.trim();
  if (normalized.length > max)
    throw new PublicError(`${label} must be no longer than ${max} characters`);
  return normalized || null;
}

function commonValues(input: CommonRecordInput) {
  if (input.id && !UUID.test(input.id)) throw new PublicError("Invalid record");
  const name = optionalText(input.name, "Name", 160);
  if (!name) throw new PublicError("Name is required");
  const rawPhone = optionalText(input.phone, "Mobile number", 40);
  const phone = rawPhone ? normalizeIndianMobile(rawPhone) : null;
  if (rawPhone && !phone)
    throw new PublicError("Enter a valid Indian mobile number");
  const email = optionalText(input.email, "Email", 254)?.toLowerCase() ?? null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new PublicError("Enter a valid email address");
  return { name, phone, email };
}

async function actorForLab(tx: Tx, labId: string, userId: string) {
  const [actor] = await tx
    .select()
    .from(users)
    .where(
      and(
        eq(users.id, userId),
        eq(users.labId, labId),
        eq(users.active, true),
        eq(users.mustChangePassword, false),
      ),
    )
    .limit(1);
  const [lab] = await tx
    .select({ status: labs.status })
    .from(labs)
    .where(eq(labs.id, labId))
    .limit(1);
  if (!actor || !lab || !["active", "trial", "trial_expired"].includes(lab.status))
    throw new AuthError();
  return actor;
}

export async function savePatient(
  labId: string,
  input: PatientRecordInput,
  userId: string,
) {
  const common = commonValues(input);
  if (!["M", "F", "O"].includes(input.gender))
    throw new PublicError("Choose a valid patient gender");
  if (
    !Number.isSafeInteger(input.ageDays) ||
    input.ageDays < 0 ||
    input.ageDays > 150 * 366
  )
    throw new PublicError("Enter a valid patient age in whole days");
  const salutation =
    input.salutation ||
    (input.gender === "F" ? "Ms" : input.gender === "M" ? "Mr" : "Mx");
  if (
    !["Mr", "Mrs", "Ms", "Baby", "Dr", "Master", "Miss", "Mx"].includes(
      salutation,
    )
  )
    throw new PublicError("Choose a valid salutation");
  const values = {
    ...common,
    salutation,
    gender: input.gender,
    ageDays: input.ageDays,
    address: optionalText(input.address, "Address", 1000),
  };
  return withLab(labId, async (tx) => {
    const actor = await actorForLab(tx, labId, userId);
    await requirePermissionForUser(
      tx,
      actor,
      input.id ? "patients.edit" : "patients.register",
    );
    if (input.id) {
      const [existing] = await tx
        .select()
        .from(patients)
        .where(eq(patients.id, input.id))
        .limit(1)
        .for("update");
      if (!existing) throw new PublicError("Patient not found", 404);
      // Review locks each case too, so edits and approval cannot race. Approved
      // identities stay frozen until amended report versions are supported.
      await tx
        .select({ id: cases.id })
        .from(cases)
        .where(eq(cases.patientId, existing.id))
        .orderBy(cases.id)
        .for("update");
      const [approved] = await tx
        .select({ id: reports.id })
        .from(reports)
        .innerJoin(cases, eq(cases.id, reports.caseId))
        .where(eq(cases.patientId, existing.id))
        .limit(1);
      if (approved)
        throw new PublicError(
          "Patient details are locked because a report has already been approved",
          409,
        );
      const [updated] = await tx
        .update(patients)
        .set({...values,ageRecordedAt:new Date(),dob:existing.dob && currentPatientAge(existing)===input.ageDays ? existing.dob : null})
        .where(eq(patients.id, existing.id))
        .returning();
      await tx
        .insert(auditLog)
        .values({
          labId,
          userId: actor.id,
          action: "patient.edited",
          entityId: updated.id,
          details: {
            before: {
              name: existing.name,
              phone: existing.phone,
              email: existing.email,
              salutation: existing.salutation,
              gender: existing.gender,
              ageDays: existing.ageDays,
              address: existing.address,
            },
            after: values,
          },
        });
      return updated;
    }
    const [created] = await tx
      .insert(patients)
      .values({ labId, ...values })
      .returning();
    await tx
      .insert(auditLog)
      .values({
        labId,
        userId: actor.id,
        action: "patient.created",
        entityId: created.id,
        details: { name: created.name },
      });
    return created;
  });
}

export async function saveDoctor(
  labId: string,
  input: DoctorRecordInput,
  userId: string,
) {
  const values = {
    ...commonValues(input),
    clinic: optionalText(input.clinic, "Clinic", 300),
    qualification: optionalText(input.qualification, "Qualification", 300),
    registration: optionalText(input.registration, "Registration number", 120),
  };
  return withLab(labId, async (tx) => {
    const actor = await actorForLab(tx, labId, userId);
    await requirePermissionForUser(tx, actor, "doctors.manage");
    if (input.id) {
      const [existing] = await tx
        .select()
        .from(doctors)
        .where(eq(doctors.id, input.id))
        .limit(1)
        .for("update");
      if (!existing) throw new PublicError("Doctor not found", 404);
      const [updated] = await tx
        .update(doctors)
        .set(values)
        .where(eq(doctors.id, existing.id))
        .returning();
      await tx
        .insert(auditLog)
        .values({
          labId,
          userId: actor.id,
          action: "doctor.edited",
          entityId: updated.id,
          details: {
            before: {
              name: existing.name,
              phone: existing.phone,
              email: existing.email,
              clinic: existing.clinic,
            },
            after: values,
          },
        });
      return updated;
    }
    const [created] = await tx
      .insert(doctors)
      .values({ labId, ...values })
      .returning();
    await tx
      .insert(auditLog)
      .values({
        labId,
        userId: actor.id,
        action: "doctor.created",
        entityId: created.id,
        details: { name: created.name },
      });
    return created;
  });
}

export async function searchRecords(
  labId: string,
  kind: RecordKind,
  query: string,
  userId: string,
) {
  if (
    !["patient", "doctor", "test"].includes(kind) ||
    typeof query !== "string" ||
    query.length > 120
  )
    throw new PublicError("Invalid record search");
  const search = `%${query.trim().replace(/[\\%_]/g, "\\$&")}%`;
  return withLab(labId, async (tx) => {
    const actor = await actorForLab(tx, labId, userId);
    const permissions: Permission[] =
      kind === "patient"
        ? ["patients.view", "patients.register"]
        : kind === "doctor"
          ? ["doctors.manage", "patients.register", "patients.view"]
          : ["tests.manage", "patients.register", "invoices.manage", "test-results.enter"];
    let authorized = false;
    for (const permission of permissions) {
      try {
        await requirePermissionForUser(tx, actor, permission);
        authorized = true;
        break;
      } catch (error) {
        if (!(error instanceof AuthError)) throw error;
      }
    }
    if (!authorized) throw new AuthError();
    if (kind === "patient")
      return (await tx
        .select({
          id: patients.id,
          name: patients.name,
          phone: patients.phone,
          email: patients.email,
          address: patients.address,
          salutation: patients.salutation,
          gender: patients.gender,
          ageDays: patients.ageDays,dob:patients.dob,createdAt:patients.createdAt,ageRecordedAt:patients.ageRecordedAt,
        })
        .from(patients)
        .where(
          or(
            ilike(patients.name, search),
            ilike(patients.email, search),
            ilike(patients.phone, search),
          ),
        )
        .orderBy(patients.name)
        .limit(30)).map(p=>({...p,ageDays:currentPatientAge(p)}));
    if (kind === "doctor")
      return tx
        .select({
          id: doctors.id,
          name: doctors.name,
          phone: doctors.phone,
          email: doctors.email,
          clinic: doctors.clinic,
          qualification: doctors.qualification,
          registration: doctors.registration,
        })
        .from(doctors)
        .where(
          or(
            ilike(doctors.name, search),
            ilike(doctors.email, search),
            ilike(doctors.phone, search),
          ),
        )
        .orderBy(doctors.name)
        .limit(30);
    return tx
      .select({
        id: tests.id,
        name: tests.name,
        code: tests.code,
        sampleType: tests.sampleType,
        pricePaise: tests.pricePaise,
      })
      .from(tests)
      .where(
        and(
          eq(tests.active, true),
          or(ilike(tests.name, search), ilike(tests.code, search)),
        ),
      )
      .orderBy(tests.name)
      .limit(30);
  });
}
