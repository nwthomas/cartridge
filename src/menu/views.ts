import type { System } from "../core/types";
import { formatSize, type CatalogEntry } from "../library/catalog";
import { SHELL_COLOR_IDS, SHELL_COLORS } from "./colors";
import { gameOptions } from "./game-options";
import type { SaveStatus } from "../library/save-sync";
import { homeItems } from "./home";
import type { MenuState } from "./state";

export interface MenuItem {
  label: string;
  detail?: string;
  badge?: System;
  local?: boolean;
  swatch?: string;
}

export type MenuView =
  | {
      kind: "list";
      title: string;
      status?: string;
      busy?: boolean;
      items: MenuItem[];
      cursor: number;
      hints: string;
      empty?: string;
    }
  | { kind: "progress"; title: string; detail: string; progress: number | null }
  | { kind: "message"; title: string; detail: string; tone: "info" | "error"; hints: string }
  | { kind: "upload"; title: string; detail: string; hints: string }
  | { kind: "info"; title: string; rows: Array<[string, string]>; hints: string };

export interface Library {
  entries: CatalogEntry[];
  loading: boolean;
  remoteError: string | null;
}

export interface ViewContext {
  library: Library;
  pausedTitle: string | null;
  online: boolean;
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
        ? "loading"
        : library.remoteError
          ? `${ctx.online ? "cloud unavailable" : "offline"} · ${onDevice} downloaded`
          : `${library.entries.length} games · ${onDevice} downloaded`;
      return {
        kind: "list",
        title: "Library",
        status,
        busy: library.loading,
        items: library.entries.map((entry) => ({
          label: entry.title,
          badge: entry.system,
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
    case "system":
      return { kind: "info", title: "System Info", rows: ctx.systemRows(), hints: "B back" };
    case "colors":
      return {
        kind: "list",
        title: "Shell Color",
        items: SHELL_COLOR_IDS.map((id) => ({ label: SHELL_COLORS[id].name, swatch: SHELL_COLORS[id].shell })),
        cursor,
        hints: "▲▼ preview · A keep · B cancel",
      };
  }
}

export interface SystemInfo {
  version: string | null;
  audio: { state: string; sampleRate: number; delayMs: number | null } | null;
  audioDropouts: number | null;
  online: boolean;
  save: SaveStatus | null;
  onDevice: number;
  storage: { usage: number; quota: number } | null;
  now: number;
}

export function systemRows(info: SystemInfo): Array<[string, string]> {
  return [
    ["Core", info.version ? `mGBA ${info.version.split(" ")[0]}` : "starting…"],
    ["Audio", info.audio ? `${info.audio.state} ${info.audio.sampleRate / 1000} kHz` : "tap to start"],
    ["Audio delay", info.audio?.delayMs == null ? "unknown" : `${Math.round(info.audio.delayMs)} ms`],
    ["Audio dropouts", info.audio && info.audioDropouts != null ? String(info.audioDropouts) : "—"],
    ["Network", info.online ? "online" : "offline"],
    ["Cloud save", saveText(info.save, info.now)],
    ["On device", `${info.onDevice} games`],
    ["Storage", info.storage ? `${formatSize(info.storage.usage)} of ${formatSize(info.storage.quota)}` : "unknown"],
  ];
}

function saveText(save: SaveStatus | null, now: number): string {
  if (!save) return "no game";
  switch (save.kind) {
    case "uploading":
      return "uploading…";
    case "pending":
      return "saving soon";
    case "failed":
      return save.offline ? "offline · will retry" : "failed · will retry";
    case "storage-full":
      return "device storage full";
    case "synced":
      return save.at === null ? "up to date" : `synced ${agoText(now - save.at)}`;
  }
}

function agoText(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 10) return "just now";
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  return `${Math.floor(s / 3600)}h ago`;
}
