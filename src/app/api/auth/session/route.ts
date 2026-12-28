import { NextRequest, NextResponse } from "next/server";
import {withLab} from "@/server/db/tenant";
import {labGrants} from "@/server/auth/permissions";
import { trialDaysLeft } from "@/server/trials";
import { marketingConfig } from "@/lib/marketing-config";
import { getSession } from "@/server/auth/session";
import { assertSameOrigin, fail } from "@/server/http";
import { PublicError } from "@/server/http-error";
export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const context = await getSession();
    if (!context) throw new PublicError("Sign in to continue", 401);
    const labPermissions=context.lab?await withLab(context.lab.id,tx=>labGrants(tx,context.user)):[];
    return NextResponse.json({labPermissions,
      ok: true,
      platformGrants: context.user.platformGrants,
      accountCode: context.accountCode,
      trial:
        context.lab && ["trial", "trial_expired"].includes(context.lab.status)
          ? {
              status: context.lab.status,
              daysLeft: trialDaysLeft(context.lab),
              whatsappHref: marketingConfig.whatsappHref,
            }
          : null,
    });
  } catch (e) {
    return fail(e);
  }
}
