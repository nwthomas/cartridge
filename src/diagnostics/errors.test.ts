import { describe, expect, test } from "bun:test";
import { getErrors, recordError, subscribeErrors } from "./errors";

describe("error capture", () => {
  test("records messages from errors, strings and objects, and notifies subscribers", () => {
    let calls = 0;
    const unsubscribe = subscribeErrors(() => calls++);
    recordError(new TypeError("boom"), "in", { frame: 3 });
    unsubscribe();
    recordError("after unsubscribe");

    const messages = getErrors().map((e) => e.message);
    expect(messages).toContain('TypeError: boom in {"frame":3}');
    expect(calls).toBe(1);
  });

  test("keeps only the most recent 20", () => {
    for (let i = 0; i < 30; i++) recordError(`e${i}`);
    const errors = getErrors();
    expect(errors.length).toBe(20);
    expect(errors.at(-1)!.message).toBe("e29");
  });
});
