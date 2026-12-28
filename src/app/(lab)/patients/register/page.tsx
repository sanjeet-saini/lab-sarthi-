import { currentPatientAge } from "@/lib/patient-age";
import { requirePagePermission } from "@/server/auth/page-access";

import { withLab } from "@/server/db/tenant";
import { doctors, patients, tests } from "@/server/db/schema";
import { eq, desc } from "drizzle-orm";
import {
  RegisterPatient,
  type RegistrationData,
} from "@/components/register-patient";
import { jsonSafe } from "@/lib/serialize";
export const dynamic = "force-dynamic";
export default async function Registration() {
  const ctx = await requirePagePermission("patients.register");
  const data = await withLab(ctx.lab.id, async (tx) => ({
    patients: (
      await tx
        .select()
        .from(patients)
        .orderBy(desc(patients.createdAt))
        .limit(30)
    ).map((p) => ({ ...p, ageDays: currentPatientAge(p) })),
    doctors: await tx
      .select()
      .from(doctors)
      .orderBy(doctors.name, doctors.id)
      .limit(30),
    tests: await tx.select().from(tests).where(eq(tests.active, true)),
  }));
  return (
    <RegisterPatient
      data={jsonSafe(data) as RegistrationData}
      user={{ name: ctx.user.name, labRole: ctx.user.labRole ?? "owner" }}
      lab={ctx.lab}
    />
  );
}
