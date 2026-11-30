import { describe, expect, test } from "bun:test";
import { accountPrefix, cleanRomName, displayTitle, keyForName, nameForKey, systemForName } from "./names";

const ME = "0b5e6c0e-5c8f-4d6b-9a50-3f1f1f6a7c21";
const THEM = "9d2c4a71-2e0b-4c1e-8f3a-6b7d5e4c3b2a";

describe("systemForName", () => {
  test("maps extensions to systems, case-insensitively", () => {
    expect(systemForName("a.gb")).toBe("gb");
    expect(systemForName("a.GBC")).toBe("gbc");
    expect(systemForName("my game.gba")).toBe("gba");
  });

  test("rejects anything else", () => {
    expect(systemForName("a.zip")).toBeNull();
    expect(systemForName("gba")).toBeNull();
  });
});

describe("cleanRomName", () => {
  test("keeps ordinary names and lowercases the extension", () => {
    expect(cleanRomName("My Game (v1.1).GBA")).toBe("My Game (v1.1).gba");
  });

  test("strips directories, control and reserved characters", () => {
    expect(cleanRomName("../../etc/evil.gb")).toBe("evil.gb");
    expect(cleanRomName("C:\\games\\a?b*c.gbc")).toBe("abc.gbc");
    expect(cleanRomName("tab\there.gb")).toBe("tab here.gb");
  });

  test("rejects non-ROMs, empty stems and dotfiles", () => {
    expect(cleanRomName("notes.txt")).toBeNull();
    expect(cleanRomName(".gba")).toBeNull();
    expect(cleanRomName("   .gb")).toBeNull();
    expect(cleanRomName("..gb")).toBeNull();
  });
});

describe("keys", () => {
  test("live under the account's prefix and round-trip", () => {
    expect(keyForName(ME, "Game.gba")).toBe(`users/${ME}/roms/Game.gba`);
    expect(nameForKey(ME, keyForName(ME, "Game.gba"))).toBe("Game.gba");
  });

  test("never resolve another account's keys", () => {
    expect(nameForKey(ME, keyForName(THEM, "Game.gba"))).toBeNull();
  });

  test("ignore keys outside the ROM folder or that aren't clean ROM names", () => {
    expect(nameForKey(ME, `users/${ME}/saves/Game.gba.sav`)).toBeNull();
    expect(nameForKey(ME, `users/${ME}/roms/`)).toBeNull();
    expect(nameForKey(ME, `users/${ME}/roms/nested/Game.gba`)).toBeNull();
    expect(nameForKey(ME, `users/${ME}/roms/readme.txt`)).toBeNull();
    expect(nameForKey(ME, "roms/Game.gba")).toBeNull();
  });

  test("account ids must be UUIDs, so they can't escape their folder", () => {
    expect(() => accountPrefix("../other")).toThrow();
    expect(() => accountPrefix("")).toThrow();
  });
});

test("displayTitle drops the extension", () => {
  expect(displayTitle("Pocket Quest.gbc")).toBe("Pocket Quest");
});
