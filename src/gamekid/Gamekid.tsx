"use client";

// The app: the handheld, its on-screen file menu, and the game.
//
// Input (keyboard + touch) is combined into one button mask. While a game runs, the mask
// goes to the emulator; otherwise newly pressed buttons drive the menu. The power switch
// (or Escape) pauses the game and opens the menu; "Resume" or the switch again goes back.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Emulator } from "../core/emulator";
import type { RomInfo } from "../core/types";
import { loadShellColor, saveShellColor, SHELL_COLOR_IDS, SHELL_COLORS, type ShellColorId } from "../device/colors";
import { Console } from "../device/Console";
import { installErrorCapture, getErrors } from "../diagnostics/errors";
import { attachKeyboard, KEY_LEGEND } from "../input/keyboard";
import { formatSize, mergeCatalog, type CatalogEntry } from "../library/catalog";
import {
  deleteLocalRom,
  listLocalRoms,
  markPlayed,
  readLocalRom,
  requestPersistentStorage,
  saveLocalRom,
} from "../library/local";
import { cleanRomName, displayTitle, MAX_ROM_BYTES } from "../library/names";
import { deleteRemoteRom, downloadRom, fetchRemoteRoms, uploadRom } from "../library/remote";
import { loadSaveFor, SaveSync } from "../library/save-sync";
import { gameOptions, type GameAction } from "../menu/game-options";
import { homeItems } from "../menu/home";
import { menuInputs, moveCursor, pressed, type MenuInput } from "../menu/navigation";
import { ScreenMenu, type MenuView } from "../menu/ScreenMenu";
import { registerServiceWorker } from "../pwa/register";

type Screen =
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

interface Game {
  name: string;
  title: string;
  info: RomInfo;
}

interface Library {
  entries: CatalogEntry[];
  loading: boolean;
  /** Why the bucket couldn't be listed (offline, not configured, signed out), if so. */
  remoteError: string | null;
}

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function Gamekid() {
  const [emulator, setEmulator] = useState<Emulator | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const [screen, setScreen] = useState<Screen>({ kind: "home" });
  const [cursor, setCursor] = useState(0);
  const [library, setLibrary] = useState<Library>({ entries: [], loading: false, remoteError: null });
  const [game, setGame] = useState<Game | null>(null);
  const [running, setRunning] = useState(false);
  const [benchmark, setBenchmark] = useState<string | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);

  const [held, setHeld] = useState(0);
  // Client-only component (no SSR), so localStorage is available on first render.
  const [color, setColor] = useState<ShellColorId>(loadShellColor);
  const keyboardMask = useRef(0);
  const touchMask = useRef(0);
  const lastMask = useRef(0);
  /** Buttons held when a game resumed: kept from the game until released. */
  const suppressed = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);
  /** Persists the running game's save (device + bucket). */
  const saveSync = useRef<SaveSync | null>(null);

  // Latest state for event handlers, which must act synchronously (a file picker or
  // audio can only start inside the user gesture that caused them).
  const state = useRef({ emulator, screen, cursor, library, game, running, color });
  useLayoutEffect(() => {
    state.current = { emulator, screen, cursor, library, game, running, color };
  });

  const go = useCallback((next: Screen, nextCursor = 0) => {
    setScreen(next);
    setCursor(nextCursor);
  }, []);

  // --- Startup -----------------------------------------------------------------------

  useEffect(() => {
    installErrorCapture();
    let cancelled = false;
    Emulator.create().then(
      (created) => {
        if (cancelled) return;
        setEmulator(created);
        if (process.env.NODE_ENV === "development") Object.assign(globalThis, { __gamekid: created });
        void registerServiceWorker(() => created.loadedUrls());
        void requestPersistentStorage().then(setPersisted);
      },
      (error: unknown) => setStartError(errorMessage(error)),
    );
    return () => {
      cancelled = true;
    };
  }, []);

  // --- Library -----------------------------------------------------------------------

  const refreshLibrary = useCallback(async () => {
    setLibrary((lib) => ({ ...lib, loading: true }));
    let local: Awaited<ReturnType<typeof listLocalRoms>> = [];
    try {
      local = await listLocalRoms();
      // Show what's on the device right away; the bucket may be slow or unreachable.
      setLibrary((lib) => ({ ...lib, entries: mergeCatalog(null, local) }));
    } catch (error) {
      console.error("gamekid: couldn't read downloaded ROMs", error);
    }
    try {
      const remote = await fetchRemoteRoms();
      setLibrary({ entries: mergeCatalog(remote, local), loading: false, remoteError: null });
    } catch (error) {
      setLibrary({ entries: mergeCatalog(null, local), loading: false, remoteError: errorMessage(error) });
    }
  }, []);

  // --- Game control ------------------------------------------------------------------

  const resume = useCallback(async () => {
    const { emulator: emu, game: current } = state.current;
    if (!emu || !current) return;
    suppressed.current = lastMask.current;
    emu.setButtons(0);
    await emu.powerOn();
    setRunning(true);
  }, []);

  const pause = useCallback(async () => {
    const emu = state.current.emulator;
    if (!emu) return;
    await emu.powerOff();
    emu.setButtons(0);
    setRunning(false);
    go({ kind: "home" });
    await saveSync.current?.flush();
  }, [go]);

  const play = useCallback(
    async (entry: CatalogEntry) => {
      const emu = state.current.emulator;
      if (!emu) return;
      try {
        let bytes = await readLocalRom(entry.name);
        const downloaded = !bytes;
        if (!bytes) {
          go({ kind: "busy", title: "Downloading", detail: entry.title, progress: 0 });
          bytes = await downloadRom(entry.name, (progress) =>
            setScreen((s) => (s.kind === "busy" ? { ...s, progress } : s)),
          );
          setScreen({ kind: "busy", title: "Saving", detail: "Keeping a copy on this device…", progress: null });
          await saveLocalRom(entry.name, bytes);
        }
        // Finish saving whatever was running before replacing it.
        await saveSync.current?.stop();
        saveSync.current = null;
        setScreen({ kind: "busy", title: "Loading save", detail: entry.title, progress: null });
        const save = await loadSaveFor(entry.name);
        setScreen({ kind: "busy", title: "Starting", detail: entry.title, progress: null });
        const info = await emu.loadRom(bytes, save.bytes);
        if (!info) {
          if (downloaded) await deleteLocalRom(entry.name).catch(() => {});
          go({
            kind: "message",
            title: "Can't play",
            detail: `${entry.title} isn't a Game Boy, Game Boy Color or Game Boy Advance ROM.`,
            tone: "error",
            back: "games",
          });
          return;
        }
        saveSync.current = new SaveSync(emu, entry.name);
        saveSync.current.start(save.needsUpload);
        await markPlayed(entry.name).catch(() => {});
        setGame({ name: entry.name, title: entry.title, info });
        setBenchmark(null);
        go({ kind: "home" });
        suppressed.current = lastMask.current;
        await emu.powerOn();
        setRunning(true);
        void refreshLibrary();
      } catch (error) {
        go({ kind: "message", title: "Can't play", detail: errorMessage(error), tone: "error", back: "games" });
      }
    },
    [go, refreshLibrary],
  );

  const upload = useCallback(
    async (file: File) => {
      const name = cleanRomName(file.name);
      if (!name) {
        go({
          kind: "message",
          title: "Can't upload",
          detail: `“${file.name}” isn't a .gb, .gbc or .gba file.`,
          tone: "error",
          back: "upload",
        });
        return;
      }
      if (file.size > MAX_ROM_BYTES) {
        go({
          kind: "message",
          title: "Can't upload",
          detail: "That file is too big for a ROM.",
          tone: "error",
          back: "upload",
        });
        return;
      }
      go({ kind: "busy", title: "Uploading", detail: displayTitle(name), progress: 0 });
      try {
        const stored = await uploadRom(file, (progress) =>
          setScreen((s) => (s.kind === "busy" ? { ...s, progress } : s)),
        );
        await saveLocalRom(stored, new Uint8Array(await file.arrayBuffer())).catch((error: unknown) =>
          console.error("gamekid: uploaded, but couldn't keep a local copy", error),
        );
        await refreshLibrary();
        go({
          kind: "message",
          title: "Uploaded",
          detail: `${displayTitle(stored)} is in your library.`,
          tone: "info",
          back: "games",
        });
      } catch (error) {
        go({ kind: "message", title: "Upload failed", detail: errorMessage(error), tone: "error", back: "upload" });
      }
    },
    [go, refreshLibrary],
  );

  const runBenchmark = useCallback(async () => {
    const emu = state.current.emulator;
    if (!emu || !state.current.game) return;
    setBenchmark("running…");
    const result = await emu.benchmark(600);
    setBenchmark(result ? `${result.msPerFrame.toFixed(2)} ms/frame · ${result.speed.toFixed(1)}×` : "no game");
  }, []);

  /** Back to the games list with the cursor on `entry`. */
  const backToGame = useCallback(
    (entry: CatalogEntry) => {
      const index = state.current.library.entries.findIndex((e) => e.name === entry.name);
      go({ kind: "games" }, Math.max(index, 0));
    },
    [go],
  );

  const runGameAction = useCallback(
    async (entry: CatalogEntry, action: GameAction) => {
      if (action === "remove-download") {
        await deleteLocalRom(entry.name).catch((error: unknown) => console.error("gamekid: remove failed", error));
        await refreshLibrary();
        backToGame(entry);
        return;
      }
      go({ kind: "busy", title: "Deleting", detail: entry.title, progress: null });
      try {
        await deleteRemoteRom(entry.name);
        await deleteLocalRom(entry.name).catch(() => {});
        await refreshLibrary();
        go({
          kind: "message",
          title: "Deleted",
          detail: `${entry.title} is gone from your library.`,
          tone: "info",
          back: "games",
        });
      } catch (error) {
        go({ kind: "message", title: "Can't delete", detail: errorMessage(error), tone: "error", back: "games" });
      }
    },
    [backToGame, go, refreshLibrary],
  );

  // --- Menu --------------------------------------------------------------------------

  const pausedTitle = game && !running ? game.title : null;
  const home = useMemo(() => homeItems(pausedTitle), [pausedTitle]);

  const handleMenu = useCallback(
    (input: MenuInput) => {
      const { screen: current, cursor: index, library: lib, game: loaded } = state.current;
      const items = homeItems(loaded && !state.current.running ? loaded.title : null);
      switch (current.kind) {
        case "home":
          if (input === "up" || input === "down") setCursor(moveCursor(index, input === "up" ? -1 : 1, items.length));
          if (input === "accept") {
            const action = items[index]?.action;
            if (action === "resume") void resume();
            if (action === "play") {
              go({ kind: "games" });
              void refreshLibrary();
            }
            if (action === "upload") go({ kind: "upload" });
            if (action === "system") go({ kind: "system" });
            if (action === "controls") go({ kind: "controls" });
            if (action === "colors") {
              const current = state.current.color;
              go({ kind: "colors", original: current }, SHELL_COLOR_IDS.indexOf(current));
            }
          }
          break;
        case "games": {
          const count = lib.entries.length;
          if (input === "up" || input === "down") setCursor(moveCursor(index, input === "up" ? -1 : 1, count));
          if (input === "left" || input === "right")
            setCursor(Math.min(Math.max(index + (input === "left" ? -5 : 5), 0), Math.max(count - 1, 0)));
          if (input === "accept" && lib.entries[index]) void play(lib.entries[index]);
          if (input === "option" && lib.entries[index] && gameOptions(lib.entries[index]).length > 0)
            go({ kind: "options", entry: lib.entries[index] });
          if (input === "back") go({ kind: "home" }, 1);
          break;
        }
        case "upload":
          if (input === "accept") fileInput.current?.click();
          if (input === "back")
            go(
              { kind: "home" },
              items.findIndex((i) => i.action === "upload"),
            );
          break;
        case "message":
          if (input === "accept" || input === "back") {
            if (current.back === "games") {
              go({ kind: "games" });
              void refreshLibrary();
            } else go({ kind: current.back });
          }
          break;
        case "options": {
          const options = gameOptions(current.entry);
          if (input === "up" || input === "down") setCursor(moveCursor(index, input === "up" ? -1 : 1, options.length));
          if (input === "accept" && options[index])
            go({ kind: "confirm", entry: current.entry, action: options[index].action });
          if (input === "back") backToGame(current.entry);
          break;
        }
        case "confirm":
          if (input === "accept") void runGameAction(current.entry, current.action);
          if (input === "back") go({ kind: "options", entry: current.entry });
          break;
        case "controls":
          if (input === "accept" || input === "back")
            go(
              { kind: "home" },
              items.findIndex((i) => i.action === "controls"),
            );
          break;
        case "system":
          if (input === "accept") void runBenchmark();
          if (input === "back")
            go(
              { kind: "home" },
              items.findIndex((i) => i.action === "system"),
            );
          break;
        case "colors": {
          if (input === "up" || input === "down") {
            const next = moveCursor(index, input === "up" ? -1 : 1, SHELL_COLOR_IDS.length);
            setCursor(next);
            setColor(SHELL_COLOR_IDS[next]); // live preview
          }
          if (input === "accept") {
            saveShellColor(SHELL_COLOR_IDS[index]);
            setColor(SHELL_COLOR_IDS[index]);
            go(
              { kind: "home" },
              items.findIndex((i) => i.action === "colors"),
            );
          }
          if (input === "back") {
            setColor(current.original);
            go(
              { kind: "home" },
              items.findIndex((i) => i.action === "colors"),
            );
          }
          break;
        }
        case "busy":
          break;
      }
    },
    [backToGame, go, play, refreshLibrary, resume, runBenchmark, runGameAction],
  );

  // --- Input -------------------------------------------------------------------------

  const update = useCallback(() => {
    const mask = keyboardMask.current | touchMask.current;
    setHeld(mask);
    const newly = pressed(lastMask.current, mask);
    lastMask.current = mask;
    const { emulator: emu, running: isRunning } = state.current;
    if (isRunning && emu) {
      suppressed.current &= mask;
      emu.setButtons(mask & ~suppressed.current);
    } else {
      for (const input of menuInputs(newly)) handleMenu(input);
    }
  }, [handleMenu]);

  useEffect(
    () =>
      attachKeyboard((mask) => {
        keyboardMask.current = mask;
        update();
      }),
    [update],
  );

  useEffect(() => {
    // Every gesture is a chance to start audio (iOS allows it only inside one).
    const unlock = () => state.current.emulator?.unlockAudio();
    const onKey = (e: KeyboardEvent) => {
      unlock();
      if (e.key !== "Escape") return;
      if (state.current.running) void pause();
      else handleMenu("back");
    };
    const onVisibility = () => {
      const visible = document.visibilityState === "visible";
      void state.current.emulator?.setPageVisible(visible);
      // iOS may never wake a backgrounded app: save now.
      if (!visible) void saveSync.current?.flush();
    };
    const onPageHide = () => void saveSync.current?.flush();
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerup", unlock, true);
    window.addEventListener("click", unlock, true);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerup", unlock, true);
      window.removeEventListener("click", unlock, true);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [handleMenu, pause]);

  const onTouchMask = useCallback(
    (mask: number) => {
      touchMask.current = mask;
      update();
    },
    [update],
  );

  const onMenuButton = useCallback(() => {
    const { running: isRunning, game: loaded } = state.current;
    if (isRunning) void pause();
    else if (loaded) void resume();
  }, [pause, resume]);

  const onTapItem = useCallback(
    (index: number) => {
      setCursor(index);
      state.current = { ...state.current, cursor: index };
      handleMenu("accept");
    },
    [handleMenu],
  );

  // --- View --------------------------------------------------------------------------

  const view = menuView({
    screen,
    cursor,
    home,
    library,
    startError,
    systemRows: () => systemRows(emulator, library, game, persisted, benchmark, getErrors().at(-1)?.message ?? null),
  });

  return (
    <>
      <Console
        frames={emulator?.frames ?? null}
        system={game?.info.system ?? null}
        showGame={running}
        held={held}
        color={color}
        onTouchMask={onTouchMask}
        onMenu={onMenuButton}
        menu={
          <ScreenMenu
            view={view}
            onTapItem={onTapItem}
            onChooseFile={() => fileInput.current?.click()}
            onBack={() => handleMenu("back")}
          />
        }
      />
      {/* No `accept`: iOS greys out file types it doesn't know (.gba), so names are checked after picking. */}
      <input
        ref={fileInput}
        type="file"
        hidden
        data-testid="rom-file"
        onChange={(e) => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = "";
          if (file) void upload(file);
        }}
      />
    </>
  );
}

function menuView({
  screen,
  cursor,
  home,
  library,
  startError,
  systemRows: rows,
}: {
  screen: Screen;
  cursor: number;
  home: ReturnType<typeof homeItems>;
  library: Library;
  startError: string | null;
  systemRows: () => Array<[string, string]>;
}): MenuView {
  if (startError) {
    return { kind: "message", title: "Can't start", detail: startError, tone: "error", hints: "Reload to retry" };
  }
  switch (screen.kind) {
    case "home":
      return {
        kind: "list",
        title: "Menu",
        items: home.map((item) => ({ label: item.label })),
        cursor,
        hints: "▲▼ choose · A select",
      };
    case "games": {
      const onDevice = library.entries.filter((e) => e.local).length;
      const status = library.loading
        ? "loading…"
        : library.remoteError
          ? `${navigator.onLine ? "cloud unavailable" : "offline"} · ${onDevice} here`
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
    case "confirm":
      return screen.action === "delete"
        ? {
            kind: "message",
            title: "Delete game?",
            detail: `${screen.entry.title} will be permanently deleted from your library${screen.entry.local ? " and this device" : ""}. This can't be undone.`,
            tone: "error",
            hints: "A delete · B cancel",
          }
        : {
            kind: "message",
            title: "Remove download?",
            detail: `${screen.entry.title} will be removed from this device${screen.entry.remote ? " (it stays in your library)" : ""}.`,
            tone: "info",
            hints: "A remove · B cancel",
          };
    case "controls":
      return {
        kind: "info",
        title: "Controls",
        rows: [...KEY_LEGEND.map(([keys, button]): [string, string] => [button, keys]), ["Menu", "Escape"]],
        hints: "Touch: tap and slide on the buttons · B back",
      };
    case "system":
      return { kind: "info", title: "System", rows: rows(), hints: "A benchmark game · B back" };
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

function systemRows(
  emulator: Emulator | null,
  library: Library,
  game: Game | null,
  persisted: boolean | null,
  benchmark: string | null,
  lastError: string | null,
): Array<[string, string]> {
  const audio = emulator?.audioInfo;
  const yes = (v: boolean) => (v ? "yes" : "no");
  return [
    ["Core", emulator ? `mGBA ${emulator.version.split(" ")[0]}` : "starting…"],
    ["Isolated", yes(globalThis.crossOriginIsolated === true)],
    ["Audio", audio ? `${audio.state} ${audio.sampleRate / 1000} kHz` : "tap to start"],
    ["Network", navigator.onLine ? "online" : "offline"],
    ["Storage", persisted === null ? "…" : persisted ? "kept" : "may be cleared"],
    ["On device", `${library.entries.filter((e) => e.local).length} games`],
    ["Benchmark", benchmark ?? (game ? "press A" : "load a game")],
    ["Last error", lastError ?? "none"],
  ];
}
