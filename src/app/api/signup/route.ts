import { NextRequest, NextResponse } from "next/server";
import { requestTrial, verifyTrial } from "@/server/trials";
import { signInUser } from "@/server/auth/session";
import { assertCaptcha } from "@/server/auth/captcha";
import { assertSameOrigin, clientIp, fail } from "@/server/http";
export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const body = await request.json();
    const ip = clientIp(request);
    if (body.action === "verify") {
      const result = await verifyTrial(
        String(body.requestId ?? ""),
        String(body.code ?? ""),
        ip,
        body.password ? String(body.password) : undefined,
      );
      await signInUser(result.user.id);
      return NextResponse.json({ ok: true, redirect: "/" });
    }
    await assertCaptcha(body.captchaToken, "register", ip);
    return NextResponse.json(await requestTrial(body, ip));
  } catch (error) {
    return fail(error);
  }
}
