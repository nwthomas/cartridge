// Optional login: when LOGIN_CODE is set, every page and API route needs a session
// cookie. The cookie holds an HMAC keyed by the code (src/server/session.ts), so it
// needs no server-side storage, and changing LOGIN_CODE signs everyone out.
import "server-only";

export { isValidSession, loginCode, safeEqual, SESSION_COOKIE, sessionToken } from "./session";

/** ~400 days, the longest browsers keep a cookie. */
export const SESSION_MAX_AGE_S = 400 * 24 * 60 * 60;
