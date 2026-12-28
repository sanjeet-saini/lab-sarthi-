import { NextRequest } from "next/server";
import { getSession } from "@/server/auth/session";
import { fail } from "@/server/http";
import { PublicError } from "@/server/http-error";
import { readLabAsset } from "@/server/storage";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
) {
  try {
    const context = await getSession();
    const path = (await params).path;
    if (
      !context?.lab ||
      context.user.mustChangePassword ||
      path.length !== 2 ||
      path[0] !== context.lab.id
    )
      throw new PublicError("Image not found", 404);
    const image = await readLabAsset(
      context.lab.id,
      `uploads/${path.join("/")}`,
    );
    return new Response(new Uint8Array(image.bytes), {
      headers: {
        "content-type": image.mime,
        "cache-control": "private, max-age=300",
        "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'none'; sandbox",
        "content-disposition": "inline",
      },
    });
  } catch (error) {
    return fail(error);
  }
}
