import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "cartridge_session";
export const SESSION_MAX_AGE_S = 400 * 24 * 60 * 60;

export const CODE_TTL_MINUTES = 10;
export const CODE_MAX_ATTEMPTS = 5;
export const CODES_PER_WINDOW = 3;

export function normalizeEmail(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const email = input.trim().toLowerCase();
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

export function allowedEmails(raw = process.env.ALLOWED_EMAILS ?? ""): Set<string> {
  return new Set(
    raw
      .split(/[\s,]+/)
      .map(normalizeEmail)
      .filter((email): email is string => email !== null),
  );
}

export function newSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function newLoginCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

export function hashLoginCode(email: string, code: string): string {
  return createHash("sha256").update(`${email}\n${code}`).digest("hex");
}

export function normalizeCode(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const code = input.replace(/\D/g, "");
  return code.length === 6 ? code : null;
}

export function safeRedirectPath(value: unknown): string {
  return typeof value === "string" && value.startsWith("/") && !value.startsWith("//") ? value : "/";
}

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
