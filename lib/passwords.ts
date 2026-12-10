import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);

/**
 * Passwords for email sign-up / log-in — Node's built-in scrypt, so
 * no new dependency is needed. Stored format:
 *   "scrypt$<salt hex>$<hash hex>"
 * The users table already has password_hash (see lib/types.ts and
 * lib/data.ts addUser). Google sign-in never sets one — those
 * accounts log in with Google, and email log-in for them is refused
 * with a message saying so.
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const hash = (await scrypt(password, salt, 64)) as Buffer;
  return `scrypt$${salt}$${hash.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string | null | undefined): Promise<boolean> {
  if (!stored || !stored.startsWith("scrypt$")) return false;
  const [, salt, hashHex] = stored.split("$");
  if (!salt || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const actual = (await scrypt(password, salt, 64)) as Buffer;
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}
