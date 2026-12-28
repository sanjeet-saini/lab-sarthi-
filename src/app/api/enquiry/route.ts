import { NextRequest, NextResponse } from "next/server";
import { createEnquiry } from "@/server/marketing";
import { clientIp, fail } from "@/server/http";
import { PublicError } from "@/server/http-error";
export async function POST(request: NextRequest) {
  try {
    const origin = request.headers.get("origin");
    const allowed = [
      process.env.APP_URL,
      ...(process.env.MARKETING_HOSTS ?? "labsarthi.in,www.labsarthi.in")
        .split(",")
        .map((h) => `https://${h.trim()}`),
      ...(process.env.NODE_ENV !== "production"
        ? [request.nextUrl.origin]
        : []),
    ];
    if (
      !origin ||
      !allowed.includes(origin) ||
      !request.headers.get("content-type")?.startsWith("application/json")
    )
      throw new PublicError("Invalid request origin", 403);
    return NextResponse.json(
      await createEnquiry(await request.json(), clientIp(request)),
    );
  } catch (e) {
    return fail(e);
  }
}
