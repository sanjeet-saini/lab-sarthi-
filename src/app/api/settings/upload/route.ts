import { NextRequest, NextResponse } from "next/server";
import { requireLabPermission } from "@/server/auth/session";
import { fail } from "@/server/http";
import { PublicError } from "@/server/http-error";
import { MAX_IMAGE_BYTES, labAssetUrl, storeLabAsset } from "@/server/storage";

import { withLab } from "@/server/db/tenant";
import { auditLog } from "@/server/db/schema";
import { auditedRoute } from "@/server/auth/audited-route";
export const POST = auditedRoute(handle);
async function handle(request: NextRequest) {
  try {
    const expected = process.env.APP_URL
      ? new URL(process.env.APP_URL).origin
      : request.nextUrl.origin;
    if (request.headers.get("origin") !== expected)
      throw new PublicError("Invalid request origin", 403);
    const context = await requireLabPermission("settings.manage");
    const contentType = request.headers.get("content-type") ?? "";
    if (!contentType.startsWith("multipart/form-data;") || !request.body)
      throw new PublicError("Choose an image file");
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      size += next.value.byteLength;
      if (size > MAX_IMAGE_BYTES + 65536) {
        await reader.cancel();
        throw new PublicError("Choose an image of at most 8 MB");
      }
      chunks.push(next.value);
    }
    const form = await new Response(new Uint8Array(Buffer.concat(chunks)), {
      headers: { "content-type": contentType },
    }).formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new PublicError("Choose an image file");
    const path = await storeLabAsset(
      context.lab.id,
      new Uint8Array(await file.arrayBuffer()),
      file.type,
    );
    await withLab(context.lab.id, (tx) =>
      tx
        .insert(auditLog)
        .values({
          labId: context.lab.id,
          userId: context.user.id,
          action: "settings.asset_uploaded",
          entityId: path,
        }),
    );
    return NextResponse.json({ path, url: labAssetUrl(path) });
  } catch (error) {
    return fail(error);
  }
}
