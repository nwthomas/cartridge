import { KEY_MAP } from "./keyboard";
import { describe, expect, test } from "bun:test";

import { Button } from "../core/types";

describe("KEY_MAP", () => {
  test("maps a key to every button", () => {
    const mapped = new Set(Object.values(KEY_MAP));
    for (const [name, bit] of Object.entries(Button)) {
      expect(mapped.has(bit), `no key for ${name}`).toBe(true);
    }
  });

  test("only maps known button bits", () => {
    const bits = new Set<number>(Object.values(Button));
    for (const bit of Object.values(KEY_MAP)) expect(bits.has(bit)).toBe(true);
  });
});
