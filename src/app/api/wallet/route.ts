import { NextRequest, NextResponse } from "next/server";
import { parsePaise } from "@/lib/money";
import { requireLabPermission } from "@/server/auth/session";
import { assertSameOrigin, fail } from "@/server/http";
import { PublicError } from "@/server/http-error";
import { requestWalletTopUp } from "@/server/wallet/requests";

import { auditedRoute } from "@/server/auth/audited-route";
export const POST = auditedRoute(handle);
async function handle(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const context = await requireLabPermission("wallet.view");
    const body = await request.json();
    if (
      body.action !== "request-top-up" ||
      typeof body.amount !== "string" ||
      typeof body.reason !== "string"
    ) {
      throw new PublicError("Invalid wallet request");
    }
    let amountPaise: bigint;
    try {
      amountPaise = parsePaise(body.amount.trim());
    } catch {
      throw new PublicError("Enter a valid wallet amount");
    }
    const notification = await requestWalletTopUp(
      context.lab.id,
      { amountPaise, reason: body.reason },
      context.user.id,
    );
    return NextResponse.json({ ok: true, id: notification.id });
  } catch (error) {
    return fail(error);
  }
}
