import { NextRequest, NextResponse } from "next/server";
import { signInUser } from "@/server/auth/session";
import { completeOidc } from "@/server/auth/sso";
import { appUrl, backToLogin, takeSsoFlow } from "@/server/auth/sso-flow";
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ provider: string }> },
) {
  const { searchParams, origin } = request.nextUrl;
  try {
    const { provider } = await params;
    const flow = await takeSsoFlow(provider);
    if (searchParams.get("error") === "access_denied")
      return backToLogin("cancelled", origin);
    const code = searchParams.get("code");
    if (!flow || !code) return backToLogin("failed", origin);
    const user = await completeOidc(provider, {
      code,
      state: searchParams.get("state") ?? "",
      expectedState: flow.state,
      verifier: flow.verifier,
      nonce: flow.nonce,
      email: flow.email,
    });
    if (!user) return backToLogin("denied", origin);
    await signInUser(user.id);
    return NextResponse.redirect(
      appUrl(
        user.mustChangePassword
          ? "/profile"
          : user.platformRole
            ? "/admin"
            : "/",
        origin,
      ),
    );
  } catch {
    return backToLogin("failed", origin);
  }
}
