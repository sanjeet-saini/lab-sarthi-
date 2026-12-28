import { NextResponse } from "next/server";
import { readFile } from "node:fs/promises";
import { getReportDownload } from "@/server/report/public";
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const report = await getReportDownload((await params).token);
  if (!report)
    return new NextResponse("Report not found", {
      status: 404,
      headers: { "cache-control": "no-store" },
    });
  try {
    return new NextResponse(new Uint8Array(await readFile(report.path)), {
      headers: {
        "content-type": "application/pdf",
        "content-disposition": `attachment; filename="${report.filename.replace(/[^a-zA-Z0-9_.-]/g, "_")}"`,
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
        "x-robots-tag": "noindex, nofollow",
      },
    });
  } catch {
    return new NextResponse("Report not available", {
      status: 404,
      headers: { "cache-control": "no-store" },
    });
  }
}
