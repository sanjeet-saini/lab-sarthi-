import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getSession } from "@/server/auth/session";
import { withLab } from "@/server/db/tenant";
import { labSettings } from "@/server/db/schema";
import { PublicError } from "@/server/http-error";
import { fail } from "@/server/http";

export async function GET() {
  try {
    const context = await getSession();
    if (!context) throw new PublicError("Sign-in required", 401);
    if (!context.lab || context.user.mustChangePassword) throw new PublicError("Permission denied",403);
    const row = await withLab(
      context.lab.id,
      async (tx) =>
        (
          await tx
            .select({ accent: labSettings.accent })
            .from(labSettings)
            .where(eq(labSettings.labId, context.lab!.id))
            .limit(1)
        )[0],
    );
    const accent =
      row?.accent && /^#[a-f\d]{6}$/i.test(row.accent) ? row.accent : "#0d9488";
    return NextResponse.json(
      { accent },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    return fail(error);
  }
}
