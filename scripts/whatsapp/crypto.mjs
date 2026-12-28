import {
  createHash,
  createCipheriv,
  createDecipheriv,
  randomBytes,
} from "node:crypto";
function key() {
  const secret = process.env.WA_SESSION_KEY;
  if (!secret || secret.length < 32)
    throw new Error("Configure WA_SESSION_KEY with at least 32 characters.");
  return createHash("sha256").update(secret).digest();
}
export function seal(scope, value) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from(scope));
  const ciphertext = Buffer.concat([
    cipher.update(value, "utf8"),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString(
    "base64",
  );
}
export function unseal(scope, encoded) {
  const buf = Buffer.from(encoded, "base64"),
    cipher = createDecipheriv("aes-256-gcm", key(), buf.subarray(0, 12));
  cipher.setAAD(Buffer.from(scope));
  cipher.setAuthTag(buf.subarray(12, 28));
  return Buffer.concat([
    cipher.update(buf.subarray(28)),
    cipher.final(),
  ]).toString("utf8");
}
