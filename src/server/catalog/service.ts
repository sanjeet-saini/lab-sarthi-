import { requiresPasswordChange } from "@/server/auth/session";
import { validTemplate, type Template } from "../../lib/patient-summary";
import { isResultType } from "../../lib/catalogue-import";
import { and, eq, ne } from "drizzle-orm";
import {
  auditLog,
  labSettings,
  labs,
  parameterRanges,
  testCategories,
  testParameters,
  tests,
  users,
} from "../db/schema";
import { withLab, withPlatform, type Tx } from "../db/tenant";
import { PublicError } from "../http-error";
import { AuthError, requirePermissionForUser } from "../auth/permissions";
import type { MasterRange } from "./master-tests";

async function catalogActor(labId: string, userId: string) {
  return withPlatform(async (tx) => {
    const [user] = await tx
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    const [lab] = await tx
      .select()
      .from(labs)
      .where(eq(labs.id, labId))
      .limit(1);
    if (
      !user?.active ||
      (await requiresPasswordChange(tx, user)) ||
      user.labId !== labId ||
      !lab ||
      !["active", "trial", "trial_expired"].includes(lab.status)
    )
      throw new AuthError();
    return user;
  });
}
function nameText(value: string, max = 160) {
  const text = value.trim();
  if (!text || text.length > max)
    throw new PublicError(`Enter a name of up to ${max} characters`);
  return text;
}
async function log(
  tx: Tx,
  labId: string,
  userId: string,
  action: string,
  entityId: string,
) {
  await tx.insert(auditLog).values({ labId, userId, action, entityId });
}

export async function getCatalog(labId: string, userId: string) {
  const actor = await catalogActor(labId, userId);
  return withLab(labId, async (tx) => {
    await requirePermissionForUser(tx, actor, "tests.manage");
    const [settings] = await tx
      .select()
      .from(labSettings)
      .where(eq(labSettings.labId, labId))
      .limit(1);
    return {
      tests: await tx.select().from(tests).orderBy(tests.name),
      parameters: (await tx
        .select()
        .from(testParameters)
        .orderBy(testParameters.position)).map(p=>({...p,resultType:p.kind})),
      ranges: await tx.select().from(parameterRanges),
      categories: await tx
        .select()
        .from(testCategories)
        .orderBy(testCategories.name),
      rangesAcknowledged: settings?.rangesAcknowledged ?? false,
    };
  });
}

export type SaveTestInput = {
  id?: string;
  name: string;
  code: string;
  categoryId?: string | null;
  sampleType: string;
  notes?: string | null;
  referenceSource?: string | null;
  container?: string | null;
  method?: string | null;
  tatHours?: number;
  pricePaise: bigint;
  active?: boolean;
};
export async function saveTest(
  labId: string,
  input: SaveTestInput,
  userId: string,
) {
  const actor = await catalogActor(labId, userId);
  const name = nameText(input.name);
  const code = input.code.trim().toUpperCase();
  const notes = reportText(input.notes, 8000);
  const referenceSource = reportText(input.referenceSource, 500);
  const sampleType = nameText(input.sampleType, 100);
  if (!/^[A-Z0-9_-]{1,32}$/.test(code))
    throw new PublicError(
      "Use up to 32 letters, digits, hyphens or underscores for the test code",
    );
  if (typeof input.pricePaise !== "bigint" || input.pricePaise < 0n)
    throw new PublicError("Enter a non-negative test price");
  if (
    input.tatHours !== undefined &&
    (!Number.isSafeInteger(input.tatHours) ||
      input.tatHours < 0 ||
      input.tatHours > 8760)
  )
    throw new PublicError("Enter a valid turnaround time in hours");
  if ((input.container?.length ?? 0) > 200 || (input.method?.length ?? 0) > 200)
    throw new PublicError(
      "Container and method must be at most 200 characters",
    );
  return withLab(labId, async (tx) => {
    await requirePermissionForUser(tx, actor, "tests.manage");
    if (
      input.id &&
      !(
        await tx
          .select({ id: tests.id })
          .from(tests)
          .where(eq(tests.id, input.id))
          .limit(1)
      )[0]
    )
      throw new PublicError("Test not found", 404);
    if (
      input.categoryId &&
      !(
        await tx
          .select({ id: testCategories.id })
          .from(testCategories)
          .where(eq(testCategories.id, input.categoryId))
          .limit(1)
      )[0]
    )
      throw new PublicError("Choose a category from this lab");
    const [duplicate] = await tx
      .select({ id: tests.id })
      .from(tests)
      .where(
        and(
          eq(tests.code, code),
          input.id ? ne(tests.id, input.id) : undefined,
        ),
      )
      .limit(1);
    if (duplicate) throw new PublicError("This test code is already in use");
    const values = {
      name,
      code,
      sampleType,
      pricePaise: input.pricePaise,
      categoryId: input.categoryId ?? null,
      notes, referenceSource,
      container: input.container ?? null,
      method: input.method ?? null,
      tatHours: input.tatHours ?? 24,
      active: input.active ?? true,
    };
    const [saved] = input.id
      ? await tx
          .update(tests)
          .set(values)
          .where(eq(tests.id, input.id))
          .returning()
      : await tx
          .insert(tests)
          .values({ labId, ...values })
          .returning();
    await log(
      tx,
      labId,
      userId,
      input.id ? "test.updated" : "test.created",
      saved.id,
    );
    return saved;
  });
}

export async function saveCategory(
  labId: string,
  input: { id?: string; name: string },
  userId: string,
) {
  const actor = await catalogActor(labId, userId);
  const name = nameText(input.name, 100);
  return withLab(labId, async (tx) => {
    await requirePermissionForUser(tx, actor, "tests.manage");
    if (
      input.id &&
      !(
        await tx
          .select({ id: testCategories.id })
          .from(testCategories)
          .where(eq(testCategories.id, input.id))
          .limit(1)
      )[0]
    )
      throw new PublicError("Category not found", 404);
    const [duplicate] = await tx
      .select({ id: testCategories.id })
      .from(testCategories)
      .where(
        and(
          eq(testCategories.name, name),
          input.id ? ne(testCategories.id, input.id) : undefined,
        ),
      )
      .limit(1);
    if (duplicate) throw new PublicError("This category already exists");
    const [saved] = input.id
      ? await tx
          .update(testCategories)
          .set({ name })
          .where(eq(testCategories.id, input.id))
          .returning()
      : await tx.insert(testCategories).values({ labId, name }).returning();
    await log(
      tx,
      labId,
      userId,
      input.id ? "category.updated" : "category.created",
      saved.id,
    );
    return saved;
  });
}

function validateRanges(ranges: MasterRange[]) {
  if (!Array.isArray(ranges) || ranges.length > 100)
    throw new PublicError("Enter at most 100 reference bands");
  return ranges.map((range) => {
    if (
      !["M", "F", "any"].includes(range.gender) ||
      !Number.isSafeInteger(range.ageMinDays) ||
      !Number.isSafeInteger(range.ageMaxDays) ||
      range.ageMinDays < 0 ||
      range.ageMaxDays < range.ageMinDays ||
      range.ageMaxDays > 73000
    )
      throw new PublicError("Check the reference age band and gender");
    const numeric = (value: string | null | undefined) => {
      if (value === undefined || value === null || value === "") return null;
      if (
        typeof value !== "string" ||
        !/^-?\d+(\.\d+)?$/.test(value) ||
        !Number.isFinite(Number(value))
      )
        throw new PublicError("Use valid numbers for reference limits");
      return value;
    };
    const low = numeric(range.low),
      high = numeric(range.high),
      critLow = numeric(range.critLow),
      critHigh = numeric(range.critHigh);
    if (
      (low !== null && high !== null && Number(low) > Number(high)) ||
      (critLow !== null && low !== null && Number(critLow) > Number(low)) ||
      (critHigh !== null && high !== null && Number(critHigh) < Number(high))
    )
      throw new PublicError("Check the order of normal and critical limits");
    if ((range.textNormal?.length ?? 0) > 2000)
      throw new PublicError("Reference text must be at most 2000 characters");
    return {
      gender: range.gender,
      ageMinDays: range.ageMinDays,
      ageMaxDays: range.ageMaxDays,
      low,
      high,
      critLow,
      critHigh,
      textNormal: range.textNormal ?? null,
    };
  });
}

function reportText(value: unknown, limit: number) {
  if (value === undefined || value === null) return value;
  if (typeof value !== "string" || value.length > limit)
    throw new PublicError(`Enter report text of up to ${limit} characters`);
  return value.trim();
}

export type SaveParameterInput = {
  id?: string;
  name: string;
  unit: string;
  method?: string | null;
  reportRange?: string | null;
  kind: "numeric" | "text" | "mixed" | "options";
  summaryTemplate?: Template | null;
  resultType?: SaveParameterInput["kind"];
  possibleMin?: string | null;
  possibleMax?: string | null;
  allowQualifiers?: boolean;
  options?: string[];
  decimals: number;
  position?: number;
  interpretation?: string | null;
  ranges: MasterRange[];
};
export async function saveParameter(
  labId: string,
  testId: string,
  input: SaveParameterInput,
  userId: string,
) {
  const actor = await catalogActor(labId, userId);
  const name = nameText(input.name);
  if (input.summaryTemplate != null && !validTemplate(input.summaryTemplate)) throw new PublicError("Complete all English and Hindi summary sentences (maximum 500 characters each)");
  const kind = input.resultType ?? input.kind;
  const validLimit = (v: unknown) => v == null || (typeof v === "string" && /^\d+(?:\.\d+)?$/.test(v) && Number.isFinite(Number(v)));
  if (!validLimit(input.possibleMin) || !validLimit(input.possibleMax) ||
      (input.possibleMin != null && input.possibleMax != null && Number(input.possibleMin)>Number(input.possibleMax)))
    throw new PublicError("Enter valid possible limits with minimum at or below maximum");
  if (input.options !== undefined && (!Array.isArray(input.options) || input.options.length>100 || input.options.some(o=>typeof o!=="string" || !o.trim() || o.length>100)))
    throw new PublicError("Enter valid result options");
  if (kind==="options" && !input.options?.length) throw new PublicError("Enter at least one result option");
  if (input.allowQualifiers !== undefined && typeof input.allowQualifiers !== "boolean") throw new PublicError("Invalid qualifier setting");
  if (
    !["numeric", "text","mixed","options"].includes(kind) ||
    !Number.isSafeInteger(input.decimals) ||
    input.decimals < 0 ||
    input.decimals > 6 ||
    input.unit.length > 80 ||
    (input.interpretation?.length ?? 0) > 4000
  )
    throw new PublicError("Check the parameter type, unit and precision");
  if (
    input.position !== undefined &&
    (!Number.isSafeInteger(input.position) ||
      input.position < 0 ||
      input.position > 1000)
  )
    throw new PublicError("Enter a valid parameter position");
  const ranges = validateRanges(input.ranges);
  if (kind === "numeric" && !ranges.length)
    throw new PublicError("Add a reference band for this numeric parameter");
  return withLab(labId, async (tx) => {
    await requirePermissionForUser(tx, actor, "tests.manage");
    if (
      !(
        await tx
          .select({ id: tests.id })
          .from(tests)
          .where(eq(tests.id, testId))
          .limit(1)
      )[0]
    )
      throw new PublicError("Test not found", 404);
    if (
      input.id &&
      !(
        await tx
          .select({ id: testParameters.id })
          .from(testParameters)
          .where(
            and(
              eq(testParameters.id, input.id),
              eq(testParameters.testId, testId),
            ),
          )
          .limit(1)
      )[0]
    )
      throw new PublicError("Parameter not found", 404);
    const values = {
      name,
      unit: input.unit.trim(),
      kind,
      summaryTemplate: input.summaryTemplate,
      method: reportText(input.method, 200),
      reportRange: reportText(input.reportRange, 1200),
      validationEdited: true,
      possibleMin: kind === "numeric" ? input.possibleMin : null,
      possibleMax: kind === "numeric" ? input.possibleMax : null,
      allowQualifiers: kind === "numeric" ? input.allowQualifiers : false,
      options: input.options,
      decimals: input.decimals,
      position: input.position ?? 0,
      interpretation: input.interpretation,
    };
    const [parameter] = input.id
      ? await tx
          .update(testParameters)
          .set(values)
          .where(eq(testParameters.id, input.id))
          .returning()
      : await tx
          .insert(testParameters)
          .values({ labId, testId, ...values })
          .returning();
    await tx
      .delete(parameterRanges)
      .where(eq(parameterRanges.parameterId, parameter.id));
    if (ranges.length)
      await tx.insert(parameterRanges).values(
        ranges.map((range) => ({
          labId,
          parameterId: parameter.id,
          ...range,
        })),
      );
    await log(
      tx,
      labId,
      userId,
      input.id ? "parameter.updated" : "parameter.created",
      parameter.id,
    );
    return parameter;
  });
}

export async function acknowledgeRanges(labId: string, userId: string) {
  const actor = await catalogActor(labId, userId);
  return withLab(labId, async (tx) => {
    await requirePermissionForUser(tx, actor, "tests.manage");
    await tx
      .insert(labSettings)
      .values({ labId, rangesAcknowledged: true })
      .onConflictDoUpdate({
        target: labSettings.labId,
        set: { rangesAcknowledged: true },
      });
    await log(tx, labId, userId, "catalogue.ranges_acknowledged", labId);
    return { acknowledged: true };
  });
}

export async function importResultTypes(labId:string, rows:unknown, userId:string) {
  if (!Array.isArray(rows) || !rows.length || rows.length > 1000) throw new PublicError("Import 1 to 1,000 rows");
  const actor=await catalogActor(labId,userId);
  return withLab(labId, async tx=>{
    await requirePermissionForUser(tx,actor,"tests.manage");
    const catalogue=await tx.select({parameter:testParameters,code:tests.code}).from(testParameters)
      .innerJoin(tests,eq(tests.id,testParameters.testId)).where(eq(testParameters.labId,labId)).for("update");
    const seen=new Set<string>();
    for (const [i,row] of rows.entries()) {
      if (!row || typeof row.code!=="string" || typeof row.name!=="string" || !isResultType(row.resultType))
        throw new PublicError("Invalid result type mapping on row "+(i+2));
      const matches=catalogue.filter(p=>p.code===row.code.trim().toUpperCase() && p.parameter.name.toLowerCase()===row.name.trim().toLowerCase());
      if (matches.length!==1) throw new PublicError("Cannot uniquely match the test and parameter on row "+(i+2));
      const p=matches[0].parameter;
      if (seen.has(p.id)) throw new PublicError("Duplicate parameter on row "+(i+2));
      seen.add(p.id);
      if (row.resultType==="options" && !p.options.length) throw new PublicError("Configure standard answers first for "+p.name);
      if (p.kind===row.resultType) continue;
      await tx.update(testParameters).set({kind:row.resultType,validationEdited:true}).where(eq(testParameters.id,p.id));
      await log(tx,labId,userId,"parameter.result_type_imported",p.id);
    }
    return {matched:seen.size};
  });
}
