import { NextRequest, NextResponse } from "next/server";
import { requireLabPermission } from "@/server/auth/session";
import { collectSample, receiveSample, saveResults } from "@/server/results/entry";
import {
  approveCase,
  rejectCase,
  requestRevision,
} from "@/server/results/review";
import { assertSameOrigin, fail } from "@/server/http";
import { PublicError } from "@/server/http-error";
import { jsonSafe } from "@/lib/serialize";
import { auditedRoute } from "@/server/auth/audited-route";
export const POST = auditedRoute(handle);
async function handle(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const b = await request.json();
    const permission =
      ["collect", "receive"].includes(b.action)
        ? "samples.collect"
        : b.action === "save"
          ? "test-results.enter"
          : "reviews.approve";
    const ctx = await requireLabPermission(permission);
    let result: unknown;
    if (b.action === "collect")
      result = await collectSample(ctx.lab.id, String(b.sampleId), ctx.user.id);
    else if (b.action === "receive")
      result = await receiveSample(ctx.lab.id, String(b.sampleId), ctx.user.id);
    else if (b.action === "save")
      result = await saveResults(
        ctx.lab.id,
        String(b.caseId),
        b.values,
        b.submit === true,
        ctx.user.id,
      );
    else if (b.action === "approve")
      result = await approveCase(
        ctx.lab.id,
        String(b.caseId),
        ctx.user.id,
        b.summaryEdits,
        b.pendingTests,
      );
    else if (b.action === "reject")
      result = await rejectCase(
        ctx.lab.id,
        String(b.caseId),
        ctx.user.id,
        String(b.note ?? ""),
      );
    else if (b.action === "revision")
      result = await requestRevision(
        ctx.lab.id,
        String(b.caseId),
        ctx.user.id,
        String(b.note ?? ""),
      );
    else throw new PublicError("Invalid result action");
    return NextResponse.json(jsonSafe(result));
  } catch (e) {
    return fail(e);
  }
}
