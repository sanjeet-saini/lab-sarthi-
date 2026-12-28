import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/server/auth/session";
import { assertSameOrigin, fail } from "@/server/http";
import { PublicError } from "@/server/http-error";
import {
  getSettingsData,
  inviteStaff,
  resendStaffInvitation,
  saveCompanySso,
  saveLabSettings,
  savePrintSettings,
  saveRolePermission,
  saveSignatory,
  updateStaff,
} from "@/server/settings";

import { auditedRoute } from "@/server/auth/audited-route";
export const POST = auditedRoute(handle);
async function handle(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const context = await getSession();
    if (!context) throw new PublicError("Sign-in required", 401);
    if (!context.lab || context.user.mustChangePassword) throw new PublicError("Permission denied",403);
    const body = await request.json();
    if (
      context.impersonatedBy &&
      [
        "update-staff",
        "resend-invite",
        "invite-staff",
        "role",
        "company-sso",
      ].includes(body.action)
    )
      throw new PublicError("Return to admin to manage account access", 403);
    const labId = context.lab.id,
      userId = context.user.id;
    if (body.action === "lab")
      return NextResponse.json(
        await saveLabSettings(labId, body.input ?? {}, userId),
      );
    if (body.action === "print")
      return NextResponse.json(
        await savePrintSettings(labId, body.input ?? {}, userId),
      );
    if (body.action === "signatory")
      return NextResponse.json(
        await saveSignatory(labId, body.input ?? {}, userId),
      );
    if (body.action === "invite-staff")
      return NextResponse.json(
        await inviteStaff(labId, body.input ?? {}, userId),
      );
    if (body.action === "update-staff")
      return NextResponse.json(
        await updateStaff(labId, body.input ?? {}, userId),
      );
    if (body.action === "resend-invite")
      return NextResponse.json(
        await resendStaffInvitation(labId, String(body.id ?? ""), userId),
      );
    if (body.action === "role")
      return NextResponse.json(
        await saveRolePermission(labId, body.input ?? {}, userId),
      );
    if (body.action === "company-sso")
      return NextResponse.json(
        await saveCompanySso(labId, body.input ?? {}, userId),
      );
    throw new PublicError("Invalid settings action");
  } catch (error) {
    return fail(error);
  }
}
export async function GET(request: NextRequest) {
  try {
    const context = await getSession();
    if (!context) throw new PublicError("Sign-in required", 401);
    if (!context.lab || context.user.mustChangePassword) throw new PublicError("Permission denied",403);
    return NextResponse.json(
      await getSettingsData(
        context.lab.id,
        context.user.id,
        request.nextUrl.searchParams.get("section") ?? "lab",
      ),
    );
  } catch (error) {
    return fail(error);
  }
}
