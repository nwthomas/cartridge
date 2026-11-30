// Email-code sign-in against Postgres (schema: db/migrations). No server-only import:
// the proxy calls findSession on every page and API request.
import { db } from "./db";
import {
  allowedEmails,
  CODE_MAX_ATTEMPTS,
  CODE_TTL_MINUTES,
  CODES_PER_WINDOW,
  hashLoginCode,
  hashToken,
  newLoginCode,
  newSessionToken,
  safeEqual,
  SESSION_MAX_AGE_S,
} from "./session";

export interface SessionAccount {
  accountId: string;
  email: string;
}

/**
 * Stores a new code for `email` and returns it for sending, or "rate-limited" when this
 * email asked for too many recently. Callers check the allow list first.
 */
export async function createLoginCode(email: string): Promise<string | "rate-limited"> {
  const sql = db();
  await sql`delete from login_codes where expires_at < now() - interval '1 day'`;
  const [{ count }] = await sql<{ count: number }[]>`
    select count(*)::int as count from login_codes
    where email = ${email} and created_at > now() - make_interval(mins => ${CODE_TTL_MINUTES})`;
  if (count >= CODES_PER_WINDOW) return "rate-limited";

  const code = newLoginCode();
  await sql`
    insert into login_codes (email, code_hash, expires_at)
    values (${email}, ${hashLoginCode(email, code)}, now() + make_interval(mins => ${CODE_TTL_MINUTES}))`;
  return code;
}

/**
 * Checks a code against the newest unused one for `email`. On success the code is used
 * up, the account is created on first sign-in, and a new session token is returned
 * along with whether this sign-in created the account.
 */
export async function redeemLoginCode(
  email: string,
  code: string,
): Promise<{ token: string; accountId: string; created: boolean } | null> {
  const sql = db();
  const [row] = await sql<{ id: string; code_hash: string; attempts: number }[]>`
    select id, code_hash, attempts from login_codes
    where email = ${email} and consumed_at is null and expires_at > now()
    order by created_at desc limit 1`;
  if (!row || row.attempts >= CODE_MAX_ATTEMPTS) return null;
  if (!safeEqual(row.code_hash, hashLoginCode(email, code))) {
    await sql`update login_codes set attempts = attempts + 1 where id = ${row.id}`;
    return null;
  }

  return sql.begin(async (tx) => {
    // Guards against the same code being redeemed twice at once.
    const used =
      await tx`update login_codes set consumed_at = now() where id = ${row.id} and consumed_at is null returning id`;
    if (used.length === 0) return null;
    // xmax = 0 only for a freshly inserted row, not one the conflict clause updated.
    const [account] = await tx<{ id: string; created: boolean }[]>`
      insert into accounts (email, last_login_at) values (${email}, now())
      on conflict (email) do update set last_login_at = now()
      returning id, (xmax = 0) as created`;
    const token = newSessionToken();
    await tx`
      insert into sessions (token_hash, account_id, expires_at)
      values (${hashToken(token)}, ${account.id}, now() + make_interval(secs => ${SESSION_MAX_AGE_S}))`;
    return { token, accountId: account.id, created: account.created };
  });
}

/** The signed-in account for a session cookie, if the session is live and still allowed. */
export async function findSession(token: string | undefined): Promise<SessionAccount | null> {
  if (!token) return null;
  const sql = db();
  const [row] = await sql<{ account_id: string; email: string; stale: boolean }[]>`
    select s.account_id, a.email, s.last_seen_at < now() - interval '1 day' as stale
    from sessions s join accounts a on a.id = s.account_id
    where s.token_hash = ${hashToken(token)} and s.expires_at > now()`;
  // Removing someone from ALLOWED_EMAILS signs them out everywhere.
  if (!row || !allowedEmails().has(row.email)) return null;
  if (row.stale) await sql`update sessions set last_seen_at = now() where token_hash = ${hashToken(token)}`;
  return { accountId: row.account_id, email: row.email };
}

export async function deleteSession(token: string | undefined): Promise<void> {
  if (token) await db()`delete from sessions where token_hash = ${hashToken(token)}`;
}
