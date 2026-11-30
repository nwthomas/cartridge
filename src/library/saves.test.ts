import { describe, expect, test } from "bun:test";
import { chooseSave, saveKeyForName } from "./saves";

const local = (over: Partial<Parameters<typeof chooseSave>[0] & object> = {}) => ({
  updatedAt: 1000,
  dirty: false,
  syncedEtag: '"abc"',
  ...over,
});
const remote = (etag: string | null, lastModified = 2000) => ({ etag, lastModified });

describe("chooseSave", () => {
  test("nothing stored anywhere", () => {
    expect(chooseSave(null, null)).toBe("none");
  });

  test("only one copy exists", () => {
    expect(chooseSave(local(), null)).toBe("local");
    expect(chooseSave(null, remote('"abc"'))).toBe("remote");
  });

  test("unsynced progress on this device wins, even over a newer upload", () => {
    expect(chooseSave(local({ dirty: true }), remote('"other"', 9999))).toBe("local");
  });

  test("same ETag as last sync: the local copy is current", () => {
    expect(chooseSave(local(), remote('"abc"', 9999))).toBe("local");
  });

  test("different ETag: another device saved since", () => {
    expect(chooseSave(local(), remote('"xyz"', 500))).toBe("remote");
  });

  test("no ETags: newer timestamp wins", () => {
    expect(chooseSave(local({ syncedEtag: null, updatedAt: 1000 }), remote(null, 2000))).toBe("remote");
    expect(chooseSave(local({ syncedEtag: null, updatedAt: 3000 }), remote(null, 2000))).toBe("local");
  });
});

test("saves live beside the ROM name", () => {
  const id = "0b5e6c0e-5c8f-4d6b-9a50-3f1f1f6a7c21";
  expect(saveKeyForName(id, "Game.gba")).toBe(`users/${id}/saves/Game.gba.sav`);
});
