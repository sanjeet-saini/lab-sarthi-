import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
} from "node:crypto";

export function tokenDigest(token: string): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32)
    throw new Error("Session security is not configured");
  return createHmac("sha256", secret).update(token).digest("hex");
}

function encryptionKey() {
  const configured = process.env.ENCRYPTION_KEY;
  if (!configured) throw new Error("Encryption is not configured");
  const key = Buffer.from(
    configured,
    /^[a-f\d]{64}$/i.test(configured) ? "hex" : "base64",
  );
  if (key.length !== 32)
    throw new Error("Encryption key must contain 32 bytes");
  return key;
}

export function encryptSecret(value: unknown): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  cipher.setAAD(Buffer.from("lab-sarthi:settings:v1"));
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(value), "utf8"),
    cipher.final(),
  ]);
  return [
    "v1",
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(".");
}

export function decryptSecret<T = Record<string, unknown>>(
  encrypted: string,
): T {
  const [version, ivText, tagText, ciphertextText, extra] =
    encrypted.split(".");
  if (version !== "v1" || !ivText || !tagText || !ciphertextText || extra)
    throw new Error("Invalid encrypted setting");
  const iv = Buffer.from(ivText, "base64url");
  const tag = Buffer.from(tagText, "base64url");
  if (iv.length !== 12 || tag.length !== 16)
    throw new Error("Invalid encrypted setting");
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), iv);
  decipher.setAAD(Buffer.from("lab-sarthi:settings:v1"));
  decipher.setAuthTag(tag);
  return JSON.parse(
    Buffer.concat([
      decipher.update(Buffer.from(ciphertextText, "base64url")),
      decipher.final(),
    ]).toString("utf8"),
  ) as T;
}
