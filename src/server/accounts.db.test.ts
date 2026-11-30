// Wipes the sign-in tables: TEST_DATABASE_URL must be a throwaway database.
import { beforeEach, expect, test } from "bun:test";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

const { createLoginCode, redeemLoginCode } = await import("./accounts");
const { db } = await import("./db");
const { consumeLimit } = await import("./rate-limit");
const { CODE_MAX_ATTEMPTS, FAILURES_PER_DAY } = await import("./session");

const dbTest = test.skipIf(!url);
const email = "player@example.com";
const wrong = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, "0");

async function newCode(): Promise<string> {
  await db()`update login_codes set created_at = created_at - interval '11 minutes'`;
  const code = await createLoginCode(email);
  if (code === "rate-limited") throw new Error("rate-limited");
  return code;
}

beforeEach(async () => {
  if (url) await db()`truncate login_codes, rate_limit_hits, sessions, accounts cascade`;
});

dbTest("parallel wrong guesses stop at the attempt limit", async () => {
  const code = await newCode();
  const results = await Promise.all(Array.from({ length: 50 }, () => redeemLoginCode(email, wrong(code))));
  expect(results.every((r) => r === null)).toBe(true);
  const [{ attempts }] = await db()`select attempts from login_codes where email = ${email}`;
  expect(attempts).toBe(CODE_MAX_ATTEMPTS);
  expect(await redeemLoginCode(email, code)).toBeNull();
});

dbTest("a code redeems once", async () => {
  const code = await newCode();
  const results = await Promise.all([redeemLoginCode(email, code), redeemLoginCode(email, code)]);
  expect(results.filter(Boolean)).toHaveLength(1);
});

dbTest("a day of wrong codes locks the email", async () => {
  for (let failures = 0; failures < FAILURES_PER_DAY;) {
    const code = await newCode();
    for (let i = 0; i < CODE_MAX_ATTEMPTS && failures < FAILURES_PER_DAY; i++, failures++) {
      await redeemLoginCode(email, wrong(code));
    }
  }
  await expect(newCode()).rejects.toThrow("rate-limited");
});

dbTest("parallel tries stop at the rate limit", async () => {
  const limit = { bucket: "test", max: 5, windowS: 60 };
  const waits = await Promise.all(Array.from({ length: 20 }, () => consumeLimit(limit, "1.2.3.4")));
  expect(waits.filter((wait) => wait === 0)).toHaveLength(5);
});
