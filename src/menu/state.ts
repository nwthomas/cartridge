// The on-screen menu as a pure state machine: (state, input) → (next state, effects).
// The app runs the effects synchronously, so ones that need the user's gesture (opening
// the file picker) still happen inside it.
import type { CatalogEntry } from "../library/catalog";
import { SHELL_COLOR_IDS, type ShellColorId } from "../ui/colors";
import { gameOptions, type GameAction } from "./game-options";
import { homeItems, type HomeAction } from "./home";
import { moveCursor, type MenuInput } from "./navigation";

export type Screen =
  | { kind: "home" }
  | { kind: "games" }
  | { kind: "upload" }
  | { kind: "busy"; title: string; detail: string; progress: number | null }
  | { kind: "message"; title: string; detail: string; tone: "info" | "error"; back: "home" | "games" | "upload" }
  | { kind: "options"; entry: CatalogEntry }
  | { kind: "confirm"; entry: CatalogEntry; action: GameAction }
  | { kind: "system" }
  | { kind: "controls" }
  | { kind: "colors"; original: ShellColorId };

export interface MenuState {
  screen: Screen;
  cursor: number;
}

/** What the menu needs to know about the rest of the app. */
export interface MenuContext {
  entries: readonly CatalogEntry[];
  pausedTitle: string | null;
  color: ShellColorId;
}

export type MenuEffect =
  | { type: "resume" }
  | { type: "refreshLibrary" }
  | { type: "play"; entry: CatalogEntry }
  | { type: "pickFile" }
  | { type: "gameAction"; entry: CatalogEntry; action: GameAction }
  | { type: "benchmark" }
  | { type: "previewColor"; color: ShellColorId }
  | { type: "saveColor"; color: ShellColorId };

export const initialMenu: MenuState = { screen: { kind: "home" }, cursor: 0 };

interface Result {
  state: MenuState;
  effects: MenuEffect[];
}

const to = (screen: Screen, cursor = 0, ...effects: MenuEffect[]): Result => ({ state: { screen, cursor }, effects });

/** Back to the home menu with the cursor on the item that led away from it. */
function home(ctx: MenuContext, from: HomeAction): Result {
  return to(
    { kind: "home" },
    Math.max(
      homeItems(ctx.pausedTitle).findIndex((i) => i.action === from),
      0,
    ),
  );
}

/** Back to the games list with the cursor on `entry`. */
function games(ctx: MenuContext, entry?: CatalogEntry): Result {
  const index = entry ? ctx.entries.findIndex((e) => e.name === entry.name) : 0;
  return to({ kind: "games" }, Math.max(index, 0));
}

export function reduceMenu(state: MenuState, input: MenuInput, ctx: MenuContext): Result {
  const { screen, cursor } = state;
  const stay = (): Result => ({ state, effects: [] });
  const move = (length: number): Result =>
    input === "up" || input === "down" ? to(screen, moveCursor(cursor, input === "up" ? -1 : 1, length)) : stay();

  switch (screen.kind) {
    case "home": {
      const items = homeItems(ctx.pausedTitle);
      if (input !== "accept") return move(items.length);
      switch (items[cursor]?.action) {
        case "resume":
          return { state, effects: [{ type: "resume" }] };
        case "play":
          return to({ kind: "games" }, 0, { type: "refreshLibrary" });
        case "upload":
          return to({ kind: "upload" });
        case "colors":
          return to({ kind: "colors", original: ctx.color }, SHELL_COLOR_IDS.indexOf(ctx.color));
        case "controls":
          return to({ kind: "controls" });
        case "system":
          return to({ kind: "system" });
        default:
          return stay();
      }
    }
    case "games": {
      const entry = ctx.entries[cursor];
      const last = Math.max(ctx.entries.length - 1, 0);
      if (input === "left" || input === "right")
        return to(screen, Math.min(Math.max(cursor + (input === "left" ? -5 : 5), 0), last));
      if (input === "accept") return entry ? { state, effects: [{ type: "play", entry }] } : stay();
      if (input === "option") return entry && gameOptions(entry).length > 0 ? to({ kind: "options", entry }) : stay();
      if (input === "back") return home(ctx, "play");
      return move(ctx.entries.length);
    }
    case "upload":
      if (input === "accept") return { state, effects: [{ type: "pickFile" }] };
      if (input === "back") return home(ctx, "upload");
      return stay();
    case "message":
      if (input !== "accept" && input !== "back") return stay();
      if (screen.back === "games") return to({ kind: "games" }, 0, { type: "refreshLibrary" });
      return screen.back === "upload" ? to({ kind: "upload" }) : to({ kind: "home" });
    case "options": {
      const options = gameOptions(screen.entry);
      if (input === "accept" && options[cursor])
        return to({ kind: "confirm", entry: screen.entry, action: options[cursor].action });
      if (input === "back") return games(ctx, screen.entry);
      return move(options.length);
    }
    case "confirm":
      if (input === "accept")
        return { state, effects: [{ type: "gameAction", entry: screen.entry, action: screen.action }] };
      if (input === "back") return to({ kind: "options", entry: screen.entry });
      return stay();
    case "controls":
      return input === "accept" || input === "back" ? home(ctx, "controls") : stay();
    case "system":
      if (input === "accept") return { state, effects: [{ type: "benchmark" }] };
      if (input === "back") return home(ctx, "system");
      return stay();
    case "colors": {
      if (input === "up" || input === "down") {
        const next = moveCursor(cursor, input === "up" ? -1 : 1, SHELL_COLOR_IDS.length);
        return to(screen, next, { type: "previewColor", color: SHELL_COLOR_IDS[next] });
      }
      if (input === "accept") {
        const result = home(ctx, "colors");
        return { ...result, effects: [{ type: "saveColor", color: SHELL_COLOR_IDS[cursor] }] };
      }
      if (input === "back") {
        const result = home(ctx, "colors");
        return { ...result, effects: [{ type: "previewColor", color: screen.original }] };
      }
      return stay();
    }
    case "busy":
      return stay();
  }
}

/** Screens that show a list the user can tap: the index tapped becomes the cursor, then "accept". */
export function tapItem(state: MenuState, index: number, ctx: MenuContext): Result {
  return reduceMenu({ ...state, cursor: index }, "accept", ctx);
}
