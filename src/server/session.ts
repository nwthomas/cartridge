// Pure helpers for email-code sign-in: tokens, code hashing, email checks. No database
// and no server-only import, so the proxy and unit tests can use them.
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "cartridge_session";
/** ~400 days, the longest browsers keep a cookie. */
export const SESSION_MAX_AGE_S = 400 * 24 * 60 * 60;

export const CODE_TTL_MINUTES = 10;
export const CODE_MAX_ATTEMPTS = 5;
/** Codes one email may request per CODE_TTL_MINUTES. */
export const CODES_PER_WINDOW = 3;

/** Lowercased and trimmed, or null if it doesn't look like an email address. */
export function normalizeEmail(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const email = input.trim().toLowerCase();
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

/** ALLOWED_EMAILS: comma- or whitespace-separated addresses allowed to sign in. */
export function allowedEmails(raw = process.env.ALLOWED_EMAILS ?? ""): Set<string> {
  return new Set(
    raw
      .split(/[\s,]+/)
      .map(normalizeEmail)
      .filter((email): email is string => email !== null),
  );
}

/** A random session token for the cookie (256 bits, base64url). */
export function newSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

/** What the database stores for a session token. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** A 6-digit sign-in code, uniformly random. */
export function newLoginCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

/** What the database stores for a code: bound to the email, so a code only works for it. */
export function hashLoginCode(email: string, code: string): string {
  return createHash("sha256").update(`${email}\n${code}`).digest("hex");
}

/** Only digits, so "123 456" or "123-456" typed from the email still works. */
export function normalizeCode(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const code = input.replace(/\D/g, "");
  return code.length === 6 ? code : null;
}

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
