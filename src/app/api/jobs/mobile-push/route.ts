import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { dispatchMobilePush } from "@/server/mobile-push";
import { fail } from "@/server/http";
export async function POST(request: NextRequest) {
  const secret = process.env.MOBILE_PUSH_JOB_SECRET ?? "",
    provided = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  if (
    secret.length < 32 ||
    Buffer.byteLength(provided) !== Buffer.byteLength(expected) ||
    !timingSafeEqual(Buffer.from(provided), Buffer.from(expected))
  )
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    await dispatchMobilePush(); return NextResponse.json({ok:true});
  } catch (error) {
    return fail(error);
  }
}

