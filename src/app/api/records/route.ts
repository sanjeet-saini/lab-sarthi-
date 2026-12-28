import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/server/auth/session";
import { assertSameOrigin, fail } from "@/server/http";
import { PublicError } from "@/server/http-error";
import {
  saveDoctor,
  savePatient,
  searchRecords,
  type RecordKind,
} from "@/server/records";
import { parsePaise } from "@/lib/money";

import { auditedRoute } from "@/server/auth/audited-route";
export const POST = auditedRoute(handle);
async function handle(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const context = await getSession();
    if (!context) throw new PublicError("Sign-in required", 401);
    if (!context.lab || context.user.mustChangePassword) throw new PublicError("Permission denied",403);
    const body = await request.json();
    if (!["create", "update"].includes(body.action))
      throw new PublicError("Invalid record action");
    if (body.action === "update" && (typeof body.id !== "string" || !body.id))
      throw new PublicError("Select a record to update");
    const common = {
      id: body.action === "update" ? body.id : undefined,
      name: body.name,
      phone: body.phone,
      email: body.email,
    };
    if (body.kind === "patient") {
      if (body.years !== undefined) {
        const parts = [body.years, body.months, body.days];
        if (parts.some(v => !/^\d+$/.test(String(v))))
          throw new PublicError("Enter a valid age in years, months and days");
        const [years, months, days] = parts.map(Number);
        if (years > 150 || months > 11 || days > (months === 11 ? 34 : 31))
          throw new PublicError("Enter a valid age in years, months and days");
        body.ageDays = years * 365 + months * 30 + days;
      }
      const ageDays =
        typeof body.ageDays === "string" && /^\d+$/.test(body.ageDays)
          ? Number(body.ageDays)
          : body.ageDays;
      return NextResponse.json(
        await savePatient(
          context.lab.id,
          {
            ...common,
            salutation: body.salutation,
            gender: body.gender,
            ageDays,
            address: body.address,
          },
          context.user.id,
        ),
      );
    }
    if (body.kind === "doctor")
      return NextResponse.json(
        await saveDoctor(
          context.lab.id,
          {
            ...common,
            clinic: body.clinic,
            qualification: body.qualification,
            registration: body.registration,
          },
          context.user.id,
        ),
      );
    if (body.kind === "test") {
      const { saveTest } = await import("@/server/catalog/service");
      let pricePaise: bigint;
      try {
        pricePaise = parsePaise(String(body.price ?? "0"));
      } catch {
        throw new PublicError("Enter a valid test price");
      }
      const result = await saveTest(
        context.lab.id,
        {
          id: common.id,
          name: body.name,
          code: body.code,
          sampleType: body.sampleType,
          pricePaise,
        },
        context.user.id,
      );
      return NextResponse.json({
        ...result,
        pricePaise: result.pricePaise.toString(),
      });
    }
    throw new PublicError("Invalid record type");
  } catch (error) {
    return fail(error);
  }
}

export async function GET(request: NextRequest) {
  try {
    const context = await getSession();
    if (!context) throw new PublicError("Sign-in required", 401);
    if (!context.lab || context.user.mustChangePassword) throw new PublicError("Permission denied",403);
    const kind = request.nextUrl.searchParams.get("kind") ?? "";
    if (!["patient", "doctor", "test"].includes(kind))
      throw new PublicError("Invalid record type");
    const result = await searchRecords(
      context.lab.id,
      kind as RecordKind,
      request.nextUrl.searchParams.get("q") ?? "",
      context.user.id,
    );
    return NextResponse.json(
      result.map((entry) =>
        "pricePaise" in entry
          ? { ...entry, pricePaise: entry.pricePaise.toString() }
          : entry,
      ),
    );
  } catch (error) {
    return fail(error);
  }
}
