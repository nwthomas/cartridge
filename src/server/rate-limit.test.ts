import { expect, test } from "bun:test";
import { AttemptLimiter } from "./rate-limit";

test("blocks after max failures until the oldest leaves the window", () => {
  const limiter = new AttemptLimiter(3, 1000);
  for (const t of [0, 100, 200]) limiter.record("ip", t);
  expect(limiter.retryAfter("ip", 300)).toBe(700);
  expect(limiter.retryAfter("ip", 1001)).toBe(0);
  expect(limiter.retryAfter("other", 300)).toBe(0);
});

test("success clears the count", () => {
  const limiter = new AttemptLimiter(2, 1000);
  limiter.record("ip", 0);
  limiter.record("ip", 1);
  limiter.reset("ip");
  expect(limiter.retryAfter("ip", 2)).toBe(0);
});
