// What the screen shows for each menu state. Pure: everything it needs comes in.
import { KEY_LEGEND } from "../input/keyboard";
import { formatSize, type CatalogEntry } from "../library/catalog";
import { SHELL_COLOR_IDS, SHELL_COLORS } from "../ui/colors";
import type { MenuView } from "../ui/ScreenMenu";
import { gameOptions } from "./game-options";
import { homeItems } from "./home";
import type { MenuState } from "./state";

export interface Library {
  entries: CatalogEntry[];
  loading: boolean;
  /** Why the bucket couldn't be listed (offline, not configured, signed out), if so. */
  remoteError: string | null;
}

export interface ViewContext {
  library: Library;
  pausedTitle: string | null;
  online: boolean;
  /** Rows for the System screen (only computed when shown). */
  systemRows: () => Array<[string, string]>;
}

export function menuView({ screen, cursor }: MenuState, ctx: ViewContext): MenuView {
  const { library } = ctx;
  switch (screen.kind) {
    case "home":
      return {
        kind: "list",
        title: "Menu",
        items: homeItems(ctx.pausedTitle).map((item) => ({ label: item.label })),
        cursor,
        hints: "▲▼ choose · A select",
      };
    case "games": {
      const onDevice = library.entries.filter((e) => e.local).length;
      const status = library.loading
        ? "loading…"
        : library.remoteError
          ? `${ctx.online ? "cloud unavailable" : "offline"} · ${onDevice} here`
          : `${library.entries.length} games · ${onDevice} here`;
      return {
        kind: "list",
        title: "Play",
        status,
        items: library.entries.map((entry) => ({
          label: entry.title,
          badge: entry.system.toUpperCase() as "GB" | "GBC" | "GBA",
          local: entry.local,
          detail: formatSize(entry.size),
        })),
        cursor,
        hints: "A play · B back · SELECT options",
        empty: library.loading
          ? "Loading…"
          : library.remoteError
            ? `No games on this device. ${library.remoteError}`
            : "No games yet. Upload one from the main menu.",
      };
    }
    case "upload":
      return {
        kind: "upload",
        title: "Upload",
        detail: "Add a .gb, .gbc or .gba file to your library.",
        hints: "A choose · B back",
      };
    case "busy":
      return { kind: "progress", title: screen.title, detail: screen.detail, progress: screen.progress };
    case "message":
      return {
        kind: "message",
        title: screen.title,
        detail: screen.detail,
        tone: screen.tone,
        hints: "A / B continue",
      };
    case "options":
      return {
        kind: "list",
        title: screen.entry.title,
        items: gameOptions(screen.entry).map((option) => ({ label: option.label })),
        cursor,
        hints: "A choose · B back",
      };
    case "confirm": {
      const { entry } = screen;
      return screen.action === "delete"
        ? {
            kind: "message",
            title: "Delete game?",
            detail: `${entry.title} will be permanently deleted from your library${entry.local ? " and this device" : ""}. This can't be undone.`,
            tone: "error",
            hints: "A delete · B cancel",
          }
        : {
            kind: "message",
            title: "Remove download?",
            detail: `${entry.title} will be removed from this device${entry.remote ? " (it stays in your library)" : ""}.`,
            tone: "info",
            hints: "A remove · B cancel",
          };
    }
    case "controls":
      return {
        kind: "info",
        title: "Controls",
        rows: [...KEY_LEGEND.map(([keys, button]): [string, string] => [button, keys]), ["Menu", "Escape"]],
        hints: "Touch: tap and slide on the buttons · B back",
      };
    case "system":
      return { kind: "info", title: "System", rows: ctx.systemRows(), hints: "A benchmark game · B back" };
    case "colors":
      return {
        kind: "list",
        title: "Shell color",
        items: SHELL_COLOR_IDS.map((id) => ({ label: SHELL_COLORS[id].name, swatch: SHELL_COLORS[id].shell })),
        cursor,
        hints: "▲▼ preview · A keep · B cancel",
      };
  }
}

export interface SystemInfo {
  version: string | null;
  isolated: boolean;
  audio: { state: string; sampleRate: number } | null;
  online: boolean;
  persisted: boolean | null;
  onDevice: number;
  benchmark: string | null;
  hasGame: boolean;
  lastError: string | null;
}

export function systemRows(info: SystemInfo): Array<[string, string]> {
  return [
    ["Core", info.version ? `mGBA ${info.version.split(" ")[0]}` : "starting…"],
    ["Isolated", info.isolated ? "yes" : "no"],
    ["Audio", info.audio ? `${info.audio.state} ${info.audio.sampleRate / 1000} kHz` : "tap to start"],
    ["Network", info.online ? "online" : "offline"],
    ["Storage", info.persisted === null ? "…" : info.persisted ? "kept" : "may be cleared"],
    ["On device", `${info.onDevice} games`],
    ["Benchmark", info.benchmark ?? (info.hasGame ? "press A" : "load a game")],
    ["Last error", info.lastError ?? "none"],
  ];
}
