import { describe, expect, test } from "bun:test";
import {
  allowedEmails,
  hashLoginCode,
  hashToken,
  newLoginCode,
  newSessionToken,
  normalizeCode,
  normalizeEmail,
  safeEqual,
  safeRedirectPath,
} from "./session";

describe("emails", () => {
  test("normalizes case and whitespace, rejects non-addresses", () => {
    expect(normalizeEmail("  Me@Example.COM ")).toBe("me@example.com");
    expect(normalizeEmail("not an email")).toBeNull();
    expect(normalizeEmail("a@b")).toBeNull();
    expect(normalizeEmail(42)).toBeNull();
  });

  test("allow list accepts commas, spaces and newlines; drops junk", () => {
    expect([...allowedEmails("A@x.com, b@y.org\nnope  c@z.io")]).toEqual(["a@x.com", "b@y.org", "c@z.io"]);
    expect(allowedEmails("").size).toBe(0);
  });
});

describe("codes", () => {
  test("six digits, zero-padded", () => {
    for (let i = 0; i < 50; i++) expect(newLoginCode()).toMatch(/^\d{6}$/);
  });

  test("typed codes keep only digits", () => {
    expect(normalizeCode("123 456")).toBe("123456");
    expect(normalizeCode("123-45")).toBeNull();
  });

  test("hash is bound to the email", () => {
    expect(hashLoginCode("a@x.com", "123456")).toBe(hashLoginCode("a@x.com", "123456"));
    expect(hashLoginCode("a@x.com", "123456")).not.toBe(hashLoginCode("b@x.com", "123456"));
  });
});

describe("session tokens", () => {
  test("random, and stored only as a hash", () => {
    const token = newSessionToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newSessionToken()).not.toBe(token);
    expect(hashToken(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(token)).not.toContain(token);
  });
});

test("safeEqual compares exactly", () => {
  expect(safeEqual("abc", "abc")).toBe(true);
  expect(safeEqual("abc", "abd")).toBe(false);
  expect(safeEqual("abc", "abcd")).toBe(false);
});

describe("safeRedirectPath", () => {
  test("keeps same-origin paths", () => {
    expect(safeRedirectPath("/")).toBe("/");
    expect(safeRedirectPath("/play?game=a.gba#x")).toBe("/play?game=a.gba#x");
  });

  test("rejects paths a browser would send to another host", () => {
    for (const value of [
      "//evil.com",
      "/\\evil.com",
      "/\\/evil.com",
      "/\t/evil.com",
      "/\n/evil.com",
      "/.//evil.com",
      "https://evil.com",
      "evil.com",
      "",
      null,
      42,
    ]) {
      expect(safeRedirectPath(value)).toBe("/");
    }
  });
});
