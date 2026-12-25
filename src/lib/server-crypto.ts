import crypto from "node:crypto";

export function generateSessionId(): string {
  // 128-bit URL-safe opaque session identifier (22 base64url chars)
  return crypto.randomBytes(16).toString("base64url");
}

export function generateOpaqueToken(): string {
  // 256-bit bearer token for sender dashboard / receiver status reporting
  return crypto.randomBytes(32).toString("base64url");
}

export function sha256Hex(input: string): string {
  return crypto.createHash("sha256").update(input, "utf8").digest("hex");
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    const bufA = Buffer.from(a, "hex");
    const bufB = Buffer.from(b, "hex");
    if (bufA.length !== bufB.length || bufA.length === 0) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  } catch {
    return false;
  }
}

export function isValidSha256Hex(value: string): boolean {
  return /^[a-f0-9]{64}$/i.test(value);
}

/**
 * Adds a random per-session 16-byte salt + scrypt key derivation on top of the
 * client-side SHA-256 PIN digest.
 */
export function saltAndHashPinDigest(clientPinHash: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(clientPinHash.toLowerCase(), salt, 32).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPinDigest(clientPinHash: string, storedSaltHash: string | null): boolean {
  if (!storedSaltHash) return false;
  const parts = storedSaltHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derivedHex = crypto.scryptSync(clientPinHash.toLowerCase(), salt, 32).toString("hex");
  return timingSafeEqualHex(derivedHex, expectedHex);
}

export function verifyOpaqueToken(providedToken: string | null, expectedHash: string | null): boolean {
  if (!providedToken || !expectedHash) return false;
  const providedHash = sha256Hex(providedToken);
  return timingSafeEqualHex(providedHash, expectedHash);
}
