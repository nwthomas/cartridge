import { describe, expect, test } from "bun:test";
import { cleanRomName, displayTitle, keyForName, nameForKey, systemForName } from "./names";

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
  test("round-trip through the bucket prefix", () => {
    expect(nameForKey(keyForName("Game.gba"))).toBe("Game.gba");
  });

  test("ignore keys outside the prefix or that aren't clean ROM names", () => {
    expect(nameForKey("saves/Game.sav")).toBeNull();
    expect(nameForKey("roms/")).toBeNull();
    expect(nameForKey("roms/nested/Game.gba")).toBeNull();
    expect(nameForKey("roms/readme.txt")).toBeNull();
  });
});

test("displayTitle drops the extension", () => {
  expect(displayTitle("Pocket Quest.gbc")).toBe("Pocket Quest");
});
