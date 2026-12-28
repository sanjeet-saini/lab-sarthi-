import { hash, verify } from "@node-rs/argon2";
import { withPlatform } from "../db/tenant";
import { findActiveUser, normalizeIdentifier } from "./identity";
import { isLoginAllowed, finishLoginAttempt } from "./rate-limit";
import { PublicError } from "../http-error";

export function validatePassword(password: string): void {
  if (password.length < 12 || password.length > 256)
    throw new PublicError("Use a password between 12 and 256 characters");
}
export async function hashPassword(password: string): Promise<string> {
  validatePassword(password);
  return hash(password, {
    algorithm: 2,
    memoryCost: 19_456,
    timeCost: 2,
    parallelism: 1,
  }); // Argon2id.
}
export async function verifyPassword(
  passwordHash: string,
  password: string,
): Promise<boolean> {
  if (password.length > 256) return false;
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}
let dummyHash: Promise<string> | undefined;
export async function signInWithPassword(
  identifier: string,
  password: string,
  ip = "unknown",
) {
  const normalized = normalizeIdentifier(identifier);
  const key = normalized ?? identifier.slice(0, 254).toLowerCase();
  if (!(await isLoginAllowed(ip, key))) return null;
  const user = await withPlatform((tx) => findActiveUser(tx, identifier));
  dummyHash ??= hashPassword("dummy-only-password-never-valid-29");
  const valid = await verifyPassword(
    user?.passwordHash || (await dummyHash),
    password,
  );
  const success = !!user?.passwordHash && valid;
  return (await finishLoginAttempt(ip, key, success)) && success ? user : null;
}
