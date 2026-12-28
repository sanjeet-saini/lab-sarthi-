import { NextRequest, NextResponse } from "next/server";
import { requireLabPermission } from "@/server/auth/session";
import {
  registerCase,
  addTestsToInvoice,
  collectDue,
} from "@/server/billing/register";
import { cancelInvoice } from "@/server/billing/cancel";
import { assertSameOrigin, fail } from "@/server/http";
import { PublicError } from "@/server/http-error";
import { parsePaise } from "@/lib/money";
import { jsonSafe } from "@/lib/serialize";
import { auditedRoute } from "@/server/auth/audited-route";
export const POST = auditedRoute(handle);
async function handle(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const b = await request.json();
    const ctx = await requireLabPermission(
      b.action === "register" ? "patients.register" : "invoices.manage",
    );
    let result: unknown;
    if (b.action === "register")
      result = await registerCase(
        ctx.lab.id,
        {
          idempotencyKey: String(b.idempotencyKey ?? ""),
          patient: b.patient,
          doctorId: b.doctorId || undefined,
          panelName: b.panelName, referringCentre: b.referringCentre,
          testIds: b.testIds,
          discount: b.discount
            ? {
                type: b.discount.type,
                value:
                  b.discount.type === "pct"
                    ? String(b.discount.value)
                    : parsePaise(String(b.discount.value)),
              }
            : undefined,
          payment: {
            mode: b.payment?.mode,
            receivedPaise: parsePaise(String(b.payment?.received ?? "0")),
            notes:
              typeof b.payment?.notes === "string"
                ? b.payment.notes
                : undefined,
          },
        },
        ctx.user.id,
      );
    else if (b.action === "cancel")
      result = await cancelInvoice(
        ctx.lab.id,
        String(b.invoiceId),
        String(b.reason ?? ""),
        ctx.user.id,
      );
    else if (b.action === "collect-due")
      result = await collectDue(
        ctx.lab.id,
        String(b.invoiceId),
        {
          mode: b.mode,
          receivedPaise: parsePaise(String(b.amount)),
          idempotencyKey: String(b.idempotencyKey ?? ""),
        },
        ctx.user.id,
      );
    else if (b.action === "add-tests")
      result = await addTestsToInvoice(
        ctx.lab.id,
        String(b.invoiceId),
        { testIds: b.testIds, idempotencyKey: String(b.idempotencyKey ?? "") },
        ctx.user.id,
      );
    else throw new PublicError("Invalid billing action");
    return NextResponse.json(jsonSafe(result));
  } catch (e) {
    return fail(e);
  }
}
