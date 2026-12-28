import { PublicError } from "@/server/http-error";
import { NextRequest, NextResponse } from "next/server";
import { requestLoginCode, verifyLoginCode } from "@/server/auth/codes";
import { signInWithPassword } from "@/server/auth/password";
import { getSession, signInUser, signOut } from "@/server/auth/session";
import { assertCaptcha } from "@/server/auth/captcha";
import { startSso } from "@/server/auth/sso-flow";
import type { CaptchaAction } from "@/lib/recaptcha";
import { assertSameOrigin, clientIp, fail } from "@/server/http";
const PROTECTED: Record<string, CaptchaAction> = {
  password: "login_password",
  "request-code": "login_code_request",
  "verify-code": "login_code_verify",
};
export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const body = await request.json();
    const identifier =
      typeof body.identifier === "string" ? body.identifier : "";
    const ip = clientIp(request);
    if (body.action === "company-sso")
      return NextResponse.json({
        redirect: await startSso("company", ip, identifier),
      });
    if (Object.hasOwn(PROTECTED, body.action))
      await assertCaptcha(body.captchaToken, PROTECTED[body.action], ip);
    if (body.action === "request-code")
      return NextResponse.json(await requestLoginCode(identifier, ip, identifier.includes("@") || body.channel === "email" ? "email" : "whatsapp"));
    if (body.action === "logout") {
      await signOut();
      return NextResponse.json({ ok: true });
    }
    if (body.action === "verify-code") {
      if (!(await verifyLoginCode(identifier, String(body.code ?? ""), ip)))
        throw new PublicError("Invalid or expired code");
    } else if (body.action === "password") {
      const user = await signInWithPassword(
        identifier,
        String(body.password ?? ""),
        ip,
      );
      if (!user) throw new PublicError("Invalid sign-in details");
      await signInUser(user.id);
    } else throw new PublicError("Invalid sign-in action");
    const session = await getSession();
    return NextResponse.json({
      redirect: session?.user.mustChangePassword
        ? "/profile"
        : session?.user.platformRole
          ? "/admin"
          : "/",
    });
  } catch (error) {
    return fail(error);
  }
}
