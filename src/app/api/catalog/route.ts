import { importResultTypes } from "@/server/catalog/service";
import { NextRequest, NextResponse } from "next/server";
import { requireLabPermission } from "@/server/auth/session";
import {
  saveTest,
  saveParameter,
  saveCategory,
  acknowledgeRanges,
} from "@/server/catalog/service";
import { assertSameOrigin, fail } from "@/server/http";
import { PublicError } from "@/server/http-error";
import { parsePaise } from "@/lib/money";
import { jsonSafe } from "@/lib/serialize";
import { auditedRoute } from "@/server/auth/audited-route";
export const POST = auditedRoute(handle);
async function handle(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const ctx = await requireLabPermission("tests.manage");
    const { action, input: b } = await request.json();
    let result: unknown;
    if (action === "save-test")
      result = await saveTest(
        ctx.lab.id,
        {
          id: b.id || undefined,
          name: b.name,
          code: b.code,
          sampleType: b.sampleType,
          pricePaise: parsePaise(String(b.price ?? "0")),
          categoryId: b.categoryId || null,
          container: b.container || undefined,
          notes: b.notes, referenceSource: b.referenceSource,
          method: b.method || undefined,
          tatHours: Number(b.tatHours ?? 24),
          active:
            b.active === undefined
              ? undefined
              : b.active === true || b.active === "true",
        },
        ctx.user.id,
      );
    else if (action === "save-category")
      result = await saveCategory(
        ctx.lab.id,
        { id: b.id || undefined, name: b.name },
        ctx.user.id,
      );
    else if (action === "save-parameter")
      result = await saveParameter(
        ctx.lab.id,
        b.testId,
        {
          ...b,
          decimals: Number(b.decimals),
          position: Number(b.position ?? 0),
        },
        ctx.user.id,
      );
    else if (action === "import-result-types")
      result = await importResultTypes(ctx.lab.id, b.rows, ctx.user.id);
    else if (action === "acknowledge")
      result = await acknowledgeRanges(ctx.lab.id, ctx.user.id);
    else throw new PublicError("Invalid catalogue action");
    return NextResponse.json(jsonSafe(result));
  } catch (e) {
    return fail(e);
  }
}
