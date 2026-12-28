import { NextRequest, NextResponse } from "next/server";
import { requireLabPermission } from "@/server/auth/session";
import {
  markDelivered,
  revokeReport,
  setCasePriority,
} from "@/server/workspace";
import { assertSameOrigin, fail } from "@/server/http";
import { PublicError } from "@/server/http-error";
import { jsonSafe } from "@/lib/serialize";
import { auditedRoute } from "@/server/auth/audited-route";
export const POST = auditedRoute(handle);
async function handle(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const b = await request.json();
    const ctx = await requireLabPermission(
      b.action === "priority" ? "workflow.manage" : "reports.send",
    );
    let result: unknown;
    if (b.action === "priority")
      result = await setCasePriority(
        ctx.lab.id,
        String(b.caseId),
        String(b.priority),
        ctx.user.id,
      );
    else if (b.action === "deliver")
      result = await markDelivered(ctx.lab.id, String(b.caseId), ctx.user.id);
    else if (b.action === "revoke") {
      if (b.confirmation !== "REVOKE")
        throw new PublicError("Type REVOKE to confirm");
      result = await revokeReport(ctx.lab.id, String(b.reportId), ctx.user.id);
    } else throw new PublicError("Invalid workflow action");
    return NextResponse.json(jsonSafe(result));
  } catch (e) {
    return fail(e);
  }
}
