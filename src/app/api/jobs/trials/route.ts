import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { runTrialMaintenance } from "@/server/trials";
import { fail } from "@/server/http";
export async function POST(request: NextRequest) {
  const secret = process.env.TRIAL_JOB_SECRET ?? "",
    provided = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  if (
    secret.length < 32 ||
    Buffer.byteLength(provided) !== Buffer.byteLength(expected) ||
    !timingSafeEqual(Buffer.from(provided), Buffer.from(expected))
  )
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    return NextResponse.json(await runTrialMaintenance());
  } catch (error) {
    return fail(error);
  }
}
