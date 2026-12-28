import { NextRequest, NextResponse } from "next/server";
import { PublicError } from "./http-error";
export function assertSameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  const expected = process.env.APP_URL
    ? new URL(process.env.APP_URL).origin
    : request.nextUrl.origin;
  if (origin !== expected) throw new PublicError("Invalid request origin", 403);
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json")
    throw new PublicError("Expected JSON");
}
export function clientIp(request: NextRequest): string {
  // Apache's proxy always appends the visitor's own address, so only the last entry
  // is true: everything before it, and x-real-ip, can be typed by the visitor.
  const nearest = request.headers
    .get("x-forwarded-for")
    ?.split(",")
    .at(-1)
    ?.trim();
  return nearest || request.headers.get("x-real-ip") || "unknown";
}
export function fail(error: unknown) {
  return NextResponse.json(
    {
      error:
        error instanceof PublicError
          ? error.message
          : "Unable to complete this request",
    },
    { status: error instanceof PublicError ? error.status : 400 },
  );
}
