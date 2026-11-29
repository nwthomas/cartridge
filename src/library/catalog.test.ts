import { describe, expect, test } from "bun:test";
import { formatSize, mergeCatalog, type LocalRom, type RemoteRom } from "./catalog";

const remote = (name: string, size = 1000): RemoteRom => ({ name, size, uploadedAt: null });
const local = (name: string, lastPlayedAt: number | null = null): LocalRom => ({
  name,
  size: 1000,
  savedAt: 1,
  lastPlayedAt,
});

describe("mergeCatalog", () => {
  test("marks where each ROM is", () => {
    const catalog = mergeCatalog([remote("Both.gba"), remote("Cloud.gb")], [local("Both.gba"), local("Device.gbc")]);
    const byName = Object.fromEntries(catalog.map((e) => [e.name, e]));
    expect(byName["Both.gba"]).toMatchObject({ local: true, remote: true, system: "gba", title: "Both" });
    expect(byName["Cloud.gb"]).toMatchObject({ local: false, remote: true, system: "gb" });
    expect(byName["Device.gbc"]).toMatchObject({ local: true, remote: false, system: "gbc" });
  });

  test("offline: shows downloaded ROMs with unknown remote state", () => {
    const catalog = mergeCatalog(null, [local("Game.gba")]);
    expect(catalog).toHaveLength(1);
    expect(catalog[0]).toMatchObject({ local: true, remote: null });
  });

  test("recently played first, then alphabetical with natural numbers", () => {
    const catalog = mergeCatalog(
      [remote("b.gb"), remote("Game 10.gb"), remote("Game 2.gb"), remote("a.gb")],
      [local("b.gb", 50), local("Game 10.gb", 100)],
    );
    expect(catalog.map((e) => e.name)).toEqual(["Game 10.gb", "b.gb", "a.gb", "Game 2.gb"]);
  });

  test("skips names that aren't ROMs", () => {
    expect(mergeCatalog([remote("notes.txt")], [])).toEqual([]);
  });
});

test("formatSize", () => {
  expect(formatSize(300)).toBe("1 KB");
  expect(formatSize(32 * 1024)).toBe("32 KB");
  expect(formatSize(4 * 1024 * 1024 + 300_000)).toBe("4.3 MB");
  expect(formatSize(16 * 1024 * 1024)).toBe("16 MB");
});
