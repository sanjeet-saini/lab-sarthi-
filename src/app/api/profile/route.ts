import { PublicError } from "@/server/http-error";
import { NextRequest, NextResponse } from "next/server";
import { acceptInvitation, updateProfile } from "@/server/auth/invitations";
import { getSession, signInUser } from "@/server/auth/session";
import { assertSameOrigin, fail } from "@/server/http";
import { consumeRateLimit } from "@/server/auth/rate-limit";
import { clientIp } from "@/server/http";
export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    if ((await getSession())?.impersonatedBy)
      throw new PublicError("Return to admin to manage credentials", 403);
    const body = await request.json();
    const details = {
      name: String(body.name ?? ""),
      phone: String(body.phone ?? ""),
      password: body.password ? String(body.password) : undefined,
      currentPassword: body.currentPassword
        ? String(body.currentPassword)
        : undefined,
    };
    if (body.token) {
      if (
        !(await consumeRateLimit(
          "invitation",
          clientIp(request),
          String(body.token).slice(0, 100),
        ))
      )
        throw new PublicError("Too many attempts. Please try later", 429);
      const user = await acceptInvitation(
        String(body.token),
        {
          ...details,
          password: details.password ?? "",
        },
        body.reset === true ? "reset" : "invite",
      );
      await signInUser(user.id);
    } else {
      const ctx = await getSession();
      if (!ctx) throw new PublicError("Sign-in required");
      await updateProfile(ctx.user.id, details);
      if (details.password) await signInUser(ctx.user.id);
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return fail(error);
  }
}
