import { describe, expect, test } from "bun:test";
import { isValidSession, safeEqual, sessionToken } from "./session";

describe("session tokens", () => {
  test("are stable for a code and differ between codes", async () => {
    const a = await sessionToken("hunter2");
    expect(await sessionToken("hunter2")).toBe(a);
    expect(await sessionToken("hunter3")).not.toBe(a);
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  test("validate only the matching cookie", async () => {
    const token = await sessionToken("code");
    expect(await isValidSession(token, "code")).toBe(true);
    expect(await isValidSession(token, "other")).toBe(false);
    expect(await isValidSession(undefined, "code")).toBe(false);
    expect(await isValidSession("", "code")).toBe(false);
  });
});

test("safeEqual compares exactly", () => {
  expect(safeEqual("abc", "abc")).toBe(true);
  expect(safeEqual("abc", "abd")).toBe(false);
  expect(safeEqual("abc", "abcd")).toBe(false);
});
