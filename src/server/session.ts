// Session tokens for the optional login. No server-only import, so the proxy and unit
// tests can use it; nothing here is secret on its own (the code comes from the env).

export const SESSION_COOKIE = "gamekid_session";
/** ~400 days, the longest browsers keep a cookie. */
export const SESSION_MAX_AGE_S = 400 * 24 * 60 * 60;

/** The configured login code, or null when login is disabled (LOGIN_CODE empty or unset). */
export function loginCode(): string | null {
  const code = process.env.LOGIN_CODE?.trim();
  return code ? code : null;
}

const encoder = new TextEncoder();

/** HMAC-SHA256 of a fixed message keyed by the login code, base64url-encoded. */
export async function sessionToken(code: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(code), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode("gamekid-session-v1")));
  let binary = "";
  for (const byte of mac) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Constant-time string comparison (only the length can leak, which isn't secret here). */
export function safeEqual(a: string, b: string): boolean {
  const x = encoder.encode(a);
  const y = encoder.encode(b);
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

export async function isValidSession(cookie: string | undefined, code: string): Promise<boolean> {
  return cookie !== undefined && safeEqual(cookie, await sessionToken(code));
}
