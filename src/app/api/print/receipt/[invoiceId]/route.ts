import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { requireLabPermission } from "@/server/auth/session";
import { withLab } from "@/server/db/tenant";
import {
  invoiceItems,
  invoices,
  labSettings,
  patients,
  payments,
  cases,
} from "@/server/db/schema";
import { renderReceiptHtml } from "@/server/print/receipt";
import { fail } from "@/server/http";
import { PublicError } from "@/server/http-error";
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ invoiceId: string }> },
) {
  try {
    const ctx = await requireLabPermission("invoices.manage");
    const { invoiceId } = await params;
    const data = await withLab(ctx.lab.id, async (tx) => {
      const [invoice] = await tx
        .select()
        .from(invoices)
        .where(eq(invoices.id, invoiceId));
      if (!invoice) throw new PublicError("Invoice not found", 404);
      const [patient] = await tx
        .select()
        .from(patients)
        .where(eq(patients.id, invoice.patientId));
      const [settings] = await tx.select().from(labSettings);
      if (!patient) throw new PublicError("Patient not found", 404);
      const [visit] = await tx
        .select()
        .from(cases)
        .where(eq(cases.invoiceId, invoiceId));
      return {
        lab: ctx.lab,
        settings: settings ?? {},
        invoice,
        patient: { ...patient, ...visit?.patientSnapshot },
        items: await tx
          .select()
          .from(invoiceItems)
          .where(
            and(
              eq(invoiceItems.invoiceId, invoiceId),
              invoice.status === "cancelled"
                ? undefined
                : eq(invoiceItems.cancelled, false),
            ),
          ),
        payments: await tx
          .select()
          .from(payments)
          .where(eq(payments.invoiceId, invoiceId)),
      };
    });
    const paper =
      request.nextUrl.searchParams.get("paper") === "80mm" ? "80mm" : "a4";
    const html = renderReceiptHtml(data, paper).replace(
      "</main>",
      '<button onclick="window.print()">Print receipt</button></main>',
    );
    return new NextResponse(html, {
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (e) {
    return fail(e);
  }
}
