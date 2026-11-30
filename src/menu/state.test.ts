import { describe, expect, test } from "bun:test";
import type { CatalogEntry } from "../library/catalog";
import { initialMenu, reduceMenu, tapItem, type MenuContext, type MenuState } from "./state";

const entry = (name: string, local = true, remote: boolean | null = true): CatalogEntry => ({
  name,
  title: name.replace(/\.\w+$/, ""),
  system: "gba",
  size: 1,
  local,
  remote,
  lastPlayedAt: null,
});

const ctx: MenuContext = {
  entries: [entry("A.gba"), entry("B.gba"), entry("C.gba", false)],
  pausedTitle: null,
  color: "grape",
};

describe("home", () => {
  test("Play opens the games list and refreshes the library", () => {
    const { state, effects } = reduceMenu(initialMenu, "accept", ctx);
    expect(state.screen.kind).toBe("games");
    expect(effects).toEqual([{ type: "refreshLibrary" }]);
  });

  test("Resume is first when a game is paused", () => {
    const { effects } = reduceMenu(initialMenu, "accept", { ...ctx, pausedTitle: "Quest" });
    expect(effects).toEqual([{ type: "resume" }]);
  });

  test("cursor wraps", () => {
    expect(reduceMenu(initialMenu, "up", ctx).state.cursor).toBe(4);
  });
});

describe("games", () => {
  const games: MenuState = { screen: { kind: "games" }, cursor: 1 };

  test("A plays the highlighted game", () => {
    expect(reduceMenu(games, "accept", ctx).effects).toEqual([{ type: "play", entry: ctx.entries[1] }]);
  });

  test("SELECT opens options, B returns to Play on the home menu", () => {
    expect(reduceMenu(games, "option", ctx).state.screen).toEqual({ kind: "options", entry: ctx.entries[1] });
    expect(reduceMenu(games, "back", ctx).state).toEqual({ screen: { kind: "home" }, cursor: 0 });
  });

  test("left/right page by five, clamped", () => {
    expect(reduceMenu(games, "right", ctx).state.cursor).toBe(2);
    expect(reduceMenu(games, "left", ctx).state.cursor).toBe(0);
  });
});

describe("options and confirm", () => {
  test("choosing an option asks for confirmation, then runs it", () => {
    const options: MenuState = { screen: { kind: "options", entry: ctx.entries[0] }, cursor: 1 };
    const confirm = reduceMenu(options, "accept", ctx).state;
    expect(confirm.screen).toEqual({ kind: "confirm", entry: ctx.entries[0], action: "delete" });
    expect(reduceMenu(confirm, "accept", ctx).effects).toEqual([
      { type: "gameAction", entry: ctx.entries[0], action: "delete" },
    ]);
    expect(reduceMenu(confirm, "back", ctx).state.screen.kind).toBe("options");
  });

  test("B from options returns to the same game in the list", () => {
    const options: MenuState = { screen: { kind: "options", entry: ctx.entries[2] }, cursor: 0 };
    expect(reduceMenu(options, "back", ctx).state).toEqual({ screen: { kind: "games" }, cursor: 2 });
  });
});

describe("colors", () => {
  const colors: MenuState = { screen: { kind: "colors", original: "grape" }, cursor: 0 };

  test("moving previews, A keeps, B restores the original", () => {
    expect(reduceMenu(colors, "down", ctx).effects).toEqual([{ type: "previewColor", color: "lavender" }]);
    expect(reduceMenu({ ...colors, cursor: 2 }, "accept", ctx).effects).toEqual([
      { type: "saveColor", color: "berry" },
    ]);
    expect(reduceMenu({ ...colors, cursor: 2 }, "back", ctx).effects).toEqual([
      { type: "previewColor", color: "grape" },
    ]);
  });
});

test("upload screen: A opens the file picker", () => {
  expect(reduceMenu({ screen: { kind: "upload" }, cursor: 0 }, "accept", ctx).effects).toEqual([{ type: "pickFile" }]);
});

test("Logout is the last home item", () => {
  expect(reduceMenu({ screen: { kind: "home" }, cursor: 4 }, "accept", ctx).effects).toEqual([{ type: "logout" }]);
});

test("busy ignores input", () => {
  const busy: MenuState = { screen: { kind: "busy", title: "x", detail: "y", progress: null }, cursor: 0 };
  expect(reduceMenu(busy, "back", ctx)).toEqual({ state: busy, effects: [] });
});

test("tapping a row selects it", () => {
  const { effects } = tapItem({ screen: { kind: "games" }, cursor: 0 }, 2, ctx);
  expect(effects).toEqual([{ type: "play", entry: ctx.entries[2] }]);
});
