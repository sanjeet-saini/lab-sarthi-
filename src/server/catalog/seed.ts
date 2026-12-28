import limits from "./possible-limits.json";
import { and, eq } from "drizzle-orm";
import {
  parameterRanges,
  testCategories,
  testParameters,
  tests,
} from "../db/schema";
import type { Tx } from "../db/client";
import { MASTER_TESTS } from "./master-tests";

/** Each lab receives independent rows. Existing prices and clinical edits are never overwritten. */
export async function seedLabTests(tx: Tx, labId: string): Promise<number> {
  let count = 0;
  for (const master of MASTER_TESTS) {
    await tx
      .insert(testCategories)
      .values({ labId, name: master.category })
      .onConflictDoNothing();
    const [category] = await tx
      .select()
      .from(testCategories)
      .where(
        and(
          eq(testCategories.labId, labId),
          eq(testCategories.name, master.category),
        ),
      )
      .limit(1);
    const [test] = await tx
      .insert(tests)
      .values({
        labId,
        code: master.code,
        name: master.name,
        categoryId: category.id,
        sampleType: master.sampleType,
        container: master.container,
        method: master.method,
        notes: master.notes,
        tatHours: master.tatHours,
        pricePaise: master.pricePaise,
      })
      .onConflictDoNothing()
      .returning();
    if (!test) continue;
    count++;
    for (const [position, definition] of master.parameters.entries()) {
      const limit = limits.find(row => row.name === definition.name && row.unit === definition.unit);
      const mixed = master.code === "WIDAL" || ["Microscopy", "Comments"].includes(definition.name);
      const options = definition.name === "HBsAg" ? ["Reactive","Nonreactive","Indeterminate"]
        : definition.name === "ABO group" ? ["A","B","AB","O"]
        : definition.name === "Rh D" ? ["Positive","Negative"]
        : definition.ranges.some(r => r.textNormal === "Negative") ? ["Positive","Negative","Indeterminate"] : [];
      const [parameter] = await tx
        .insert(testParameters)
        .values({
          labId,
          testId: test.id,
          name: definition.name,
          unit: definition.unit,
          method: definition.method,
          decimals: definition.decimals,
          kind: mixed ? "mixed" : definition.kind,
          possibleMin: limit ? String(limit.min) : null,
          possibleMax: limit?.max == null ? null : String(limit.max),
          allowQualifiers: definition.kind === "numeric",
          options,
          position,
          interpretation: definition.interpretation,
        })
        .returning();
      if (definition.ranges.length)
        await tx
          .insert(parameterRanges)
          .values(
            definition.ranges.map((reference) => ({
              labId,
              parameterId: parameter.id,
              ...reference,
            })),
          );
    }
  }
  return count;
}
