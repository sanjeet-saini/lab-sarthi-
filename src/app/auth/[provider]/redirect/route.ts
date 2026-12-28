import { NextRequest, NextResponse } from "next/server";
import { backToLogin, startSso } from "@/server/auth/sso-flow";
import { clientIp } from "@/server/http";
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ provider: string }> },
) {
  try {
    const { provider } = await params;
    // Company sign-in needs an email address and starts from the page instead,
    // so that addresses never end up in URLs and server logs.
    return NextResponse.redirect(await startSso(provider, clientIp(request)));
  } catch {
    return backToLogin("unavailable", request.nextUrl.origin);
  }
}
