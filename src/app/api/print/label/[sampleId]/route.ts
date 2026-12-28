import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { requireLabPermission } from "@/server/auth/session";
import { withLab } from "@/server/db/tenant";
import {
  samples,
  cases,
  patients,
  invoiceItems,
  labSettings,
  tests as catalogTests,
} from "@/server/db/schema";
import { renderLabelHtml } from "@/server/print/label";
import { fail } from "@/server/http";
import { PublicError } from "@/server/http-error";
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ sampleId: string }> },
) {
  try {
    const ctx = await requireLabPermission("samples.collect");
    const {sampleId}=await params;
    if(!/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(sampleId)) throw new PublicError("Sample not found",404);
    const data = await withLab(ctx.lab.id, async (tx) => {
      const [sample] = await tx
        .select()
        .from(samples)
        .where(eq(samples.id, sampleId));
      if (!sample) throw new PublicError("Sample not found",404);
      if (!sample.accession)
        throw new PublicError(
          "Collect the sample before printing its accession label",
        );
      const [c] = await tx
        .select()
        .from(cases)
        .where(eq(cases.id, sample.caseId));
      const [p] = await tx
        .select()
        .from(patients)
        .where(eq(patients.id, c.patientId));
      const items = await tx
        .select({
          sampleType: invoiceItems.sampleType,
          cancelled: invoiceItems.cancelled,
          code: catalogTests.code,
        })
        .from(invoiceItems)
        .innerJoin(catalogTests, eq(invoiceItems.testId, catalogTests.id))
        .where(eq(invoiceItems.invoiceId, c.invoiceId));
      const [settings] = await tx.select().from(labSettings);
      return {
        accession: sample.accession,
        patientName:
          typeof c.patientSnapshot.name === "string"
            ? c.patientSnapshot.name
            : p.name,
        testCodes: items
          .filter((i) => i.sampleType === sample.sampleType && !i.cancelled)
          .map((i) => i.code),
        widthMm: settings?.print.labelWidth ?? 50,
        heightMm: settings?.print.labelHeight ?? 25,
      };
    });
    return new NextResponse(await renderLabelHtml(data), {
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "private, no-store",
      },
    });
  } catch (e) {
    return fail(e);
  }
}
