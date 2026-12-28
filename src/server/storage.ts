import { randomUUID } from "node:crypto";
import { mkdir, readFile, realpath, stat, writeFile } from "node:fs/promises";
import { isAbsolute, relative, resolve } from "node:path";
import { PublicError } from "./http-error";

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const UUID = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
export function dataRoot() {
  return resolve(process.env.DATA_DIR || resolve(process.cwd(), "data"));
}
function inside(root: string, file: string) {
  const path = relative(root, file);
  return !!path && !path.startsWith("..") && !isAbsolute(path);
}
export function validateImageUpload(bytes: Uint8Array, mime: string) {
  if (!bytes.byteLength || bytes.byteLength > MAX_IMAGE_BYTES)
    throw new PublicError("Choose a PNG or JPEG image of at most 8 MB");
  const buffer = Buffer.from(bytes);
  const actual = buffer
    .subarray(0, 8)
    .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    ? "image/png"
    : buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255
      ? "image/jpeg"
      : null;
  if (!actual || actual !== mime)
    throw new PublicError("The file content must match a PNG or JPEG image");
  return {
    mime: actual,
    extension: actual === "image/png" ? "png" : "jpg",
  } as const;
}
export function assertLabAsset(labId: string, stored: string) {
  if (
    !UUID.test(labId) ||
    typeof stored !== "string" ||
    !new RegExp(`^uploads/${labId}/[a-f0-9-]{36}\\.(png|jpg)$`, "i").test(
      stored,
    )
  )
    throw new PublicError("Choose an image uploaded to this lab");
  return stored;
}
export async function storeLabAsset(
  labId: string,
  bytes: Uint8Array,
  mime: string,
): Promise<string> {
  if (!UUID.test(labId)) throw new PublicError("Invalid lab");
  const image = validateImageUpload(bytes, mime);
  const root = resolve(dataRoot(), "uploads");
  const directory = resolve(root, labId);
  await mkdir(directory, { recursive: true });
  const [realRoot, realDirectory] = await Promise.all([
    realpath(root),
    realpath(directory),
  ]);
  if (!inside(realRoot, realDirectory))
    throw new PublicError("Invalid image storage");
  const name = `${randomUUID()}.${image.extension}`;
  await writeFile(resolve(realDirectory, name), bytes, {
    flag: "wx",
    mode: 0o600,
  });
  return `uploads/${labId}/${name}`;
}
export async function readLabAsset(labId: string, stored: string) {
  assertLabAsset(labId, stored);
  const root = resolve(dataRoot(), "uploads", labId);
  const file = resolve(dataRoot(), stored);
  const [realRoot, realFile] = await Promise.all([
    realpath(root),
    realpath(file),
  ]);
  if (!inside(realRoot, realFile)) throw new PublicError("Invalid image path");
  const metadata = await stat(realFile);
  if (!metadata.isFile() || metadata.size > MAX_IMAGE_BYTES)
    throw new PublicError("Invalid lab image");
  const bytes = await readFile(realFile);
  const mime = stored.endsWith(".png") ? "image/png" : "image/jpeg";
  validateImageUpload(bytes, mime);
  return { bytes, mime };
}
export function labAssetUrl(stored: string) {
  return `/api/files/${stored.replace(/^uploads\//, "")}`;
}
