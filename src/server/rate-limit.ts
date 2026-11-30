import { db } from "./db";

export interface Limit {
  bucket: string;
  max: number;
  windowS: number;
}

export const SEND_LIMIT: Limit = { bucket: "send", max: 10, windowS: 10 * 60 };
export const GUESS_LIMIT: Limit = { bucket: "guess", max: 10, windowS: 10 * 60 };

/** Records a try and returns 0, or returns the milliseconds until the next try is allowed. */
export function consumeLimit({ bucket, max, windowS }: Limit, key: string): Promise<number> {
  return db().begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtextextended(${`${bucket}:${key}`}, 0))`;
    await tx`delete from rate_limit_hits where created_at < now() - interval '1 day'`;
    const [{ count, oldest }] = await tx<{ count: number; oldest: Date | null }[]>`
      select count(*)::int as count, min(created_at) as oldest from rate_limit_hits
      where bucket = ${bucket} and key = ${key} and created_at > now() - make_interval(secs => ${windowS})`;
    if (count >= max && oldest) return Math.max(1, oldest.getTime() + windowS * 1000 - Date.now());
    await tx`insert into rate_limit_hits (bucket, key) values (${bucket}, ${key})`;
    return 0;
  });
}

export async function clearLimit({ bucket }: Limit, key: string): Promise<void> {
  await db()`delete from rate_limit_hits where bucket = ${bucket} and key = ${key}`;
}
