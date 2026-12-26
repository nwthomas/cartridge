// No server-only import here or in db.ts/session.ts: the proxy uses findSession.
import type postgres from "postgres";
import { db } from "./db";
import {
  allowedEmails,
  CODE_MAX_ATTEMPTS,
  CODE_TTL_MINUTES,
  CODES_PER_DAY,
  CODES_PER_WINDOW,
  FAILURES_PER_DAY,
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

// Parallel requests for one email take turns, so none can slip past the limits.
const lockEmail = (tx: postgres.TransactionSql, email: string) =>
  tx`select pg_advisory_xact_lock(hashtextextended(${`login:${email}`}, 0))`;

async function usage(tx: postgres.TransactionSql, email: string) {
  const [row] = await tx<{ recent: number; today: number; failures: number }[]>`
    select
      count(*) filter (where created_at > now() - make_interval(mins => ${CODE_TTL_MINUTES}))::int as recent,
      count(*)::int as today,
      coalesce(sum(attempts), 0)::int as failures
    from login_codes
    where email = ${email} and created_at > now() - interval '1 day'`;
  return row;
}

export async function createLoginCode(email: string): Promise<string | "rate-limited"> {
  return db().begin(async (tx) => {
    await lockEmail(tx, email);
    await tx`delete from login_codes where expires_at < now() - interval '1 day'`;
    const { recent, today, failures } = await usage(tx, email);
    if (recent >= CODES_PER_WINDOW || today >= CODES_PER_DAY || failures >= FAILURES_PER_DAY) return "rate-limited";

    const code = newLoginCode();
    await tx`
      insert into login_codes (email, code_hash, expires_at)
      values (${email}, ${hashLoginCode(email, code)}, now() + make_interval(mins => ${CODE_TTL_MINUTES}))`;
    return code;
  });
}

export async function redeemLoginCode(
  email: string,
  code: string,
): Promise<{ token: string; accountId: string; created: boolean } | null> {
  return db().begin(async (tx) => {
    await lockEmail(tx, email);
    if ((await usage(tx, email)).failures >= FAILURES_PER_DAY) return null;
    const [row] = await tx<{ id: string; code_hash: string; attempts: number }[]>`
      select id, code_hash, attempts from login_codes
      where email = ${email} and consumed_at is null and expires_at > now()
      order by created_at desc limit 1`;
    if (!row || row.attempts >= CODE_MAX_ATTEMPTS) return null;
    if (!safeEqual(row.code_hash, hashLoginCode(email, code))) {
      await tx`update login_codes set attempts = attempts + 1 where id = ${row.id}`;
      return null;
    }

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

const SESSION_CACHE_TTL_MS = 30_000;
// Every API request otherwise looks its session up in the database. A brief
// per-token cache keeps that off the hot path; logging out or removing
// someone from ALLOWED_EMAILS takes up to this long to take effect.
const sessionCache = new Map<string, { at: number; account: SessionAccount }>();

export async function findSession(token: string | undefined): Promise<SessionAccount | null> {
  if (!token) return null;
  const hash = hashToken(token);
  const hit = sessionCache.get(hash);
  if (hit && Date.now() - hit.at < SESSION_CACHE_TTL_MS) return hit.account;
  const sql = db();
  const [row] = await sql<{ account_id: string; email: string; stale: boolean }[]>`
    select s.account_id, a.email, s.last_seen_at < now() - interval '1 day' as stale
    from sessions s join accounts a on a.id = s.account_id
    where s.token_hash = ${hash} and s.expires_at > now()`;
  // Removing someone from ALLOWED_EMAILS signs them out everywhere.
  if (!row || !allowedEmails().has(row.email)) return null;
  if (row.stale) await sql`update sessions set last_seen_at = now() where token_hash = ${hash}`;
  const account = { accountId: row.account_id, email: row.email };
  if (sessionCache.size >= 500) sessionCache.clear();
  sessionCache.set(hash, { at: Date.now(), account });
  return account;
}

export async function deleteSession(token: string | undefined): Promise<void> {
  if (token) {
    sessionCache.delete(hashToken(token));
    await db()`delete from sessions where token_hash = ${hashToken(token)}`;
  }
}
