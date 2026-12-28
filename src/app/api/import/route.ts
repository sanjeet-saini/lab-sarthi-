import { NextRequest } from "next/server";
import { requireLabPermission } from "@/server/auth/session";
import { auditedRoute } from "@/server/auth/audited-route";
import { PublicError } from "@/server/http-error";
import { fail } from "@/server/http";
import { readImport, importSheet, MAX_BYTES } from "@/server/import";
import { importFields, type ImportKind } from "@/lib/import-fields";
export const POST = auditedRoute(async (req: NextRequest) => {
  try {
    if (
      req.headers.get("origin") !==
      new URL(process.env.APP_URL ?? req.url).origin
    )
      throw new PublicError("Invalid request origin", 403);
    const { lab, user } = await requireLabPermission("settings.manage");
    if (Number(req.headers.get("content-length")) > MAX_BYTES + 65536)
      throw new PublicError("Choose a file of up to 20 MB.", 413);
    const form = await req.formData(),
      file = form.get("file"),
      kind = String(form.get("kind")) as ImportKind,
      action = form.get("action");
    if (!(file instanceof File) || !Object.hasOwn(importFields, kind))
      throw new PublicError("Choose a file and record type.");
    const sheet = await readImport(file);
    let data;
    if (action === "columns")
      data = { headers: sheet.headers, count: sheet.rows.length };
    else {
      if (action !== "preview" && action !== "import")
        throw new PublicError("Unknown operation.");
      const map = JSON.parse(String(form.get("mapping")));
      if (!map || typeof map !== "object" || Array.isArray(map))
        throw new PublicError("Map the columns.");
      data = await importSheet(
        lab.id,
        user.id,
        kind,
        sheet,
        map,
        action === "import",
      );
    }
    return Response.json(data, {
      headers: { "cache-control": "private, no-store" },
    });
  } catch (e) {
    return fail(e);
  }
});
