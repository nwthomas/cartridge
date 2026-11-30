"use client";

// The app: the console, its on-screen menu and the game. Keyboard and touch combine into
// one button mask. While a game runs it goes to the emulator; otherwise new presses drive
// the menu (src/menu/state.ts). MENU or Escape pauses the game and opens the menu.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Emulator } from "../core/emulator";
import type { RomInfo } from "../core/types";
import { installErrorCapture } from "../diagnostics/errors";
import { attachKeyboard } from "../input/keyboard";
import { mergeCatalog, type CatalogEntry } from "../library/catalog";
import {
  deleteLocalRom,
  estimateStorage,
  forgetAccount,
  listLocalRoms,
  markPlayed,
  readLocalRom,
  requestPersistentStorage,
  saveLocalRom,
} from "../library/local";
import { cleanRomName, displayTitle, MAX_ROM_BYTES } from "../library/names";
import { deleteRemoteRom, downloadRom, fetchRemoteRoms, uploadRom } from "../library/remote";
import { loadSaveFor, SaveSync, type SaveStatus } from "../library/save-sync";
import type { GameAction } from "../menu/game-options";
import { menuInputs, pressed, type MenuInput } from "../menu/navigation";
import {
  initialMenu,
  reduceMenu,
  tapItem,
  type MenuContext,
  type MenuEffect,
  type MenuState,
  type Screen,
} from "../menu/state";
import { menuView, systemRows, type Library } from "../menu/views";
import { registerServiceWorker } from "../pwa/register";
import { loadShellColor, saveShellColor, type ShellColorId } from "./colors";
import { Console } from "./Console";
import { ScreenMenu, type MenuView } from "./ScreenMenu";

interface Game {
  name: string;
  title: string;
  info: RomInfo;
}

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function App() {
  const [emulator, setEmulator] = useState<Emulator | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const [menu, setMenu] = useState<MenuState>(initialMenu);
  const [library, setLibrary] = useState<Library>({ entries: [], loading: false, remoteError: null });
  const [game, setGame] = useState<Game | null>(null);
  const [running, setRunning] = useState(false);
  const [held, setHeld] = useState(0);
  const [storage, setStorage] = useState<{ usage: number; quota: number } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [saveStatus, setSaveStatus] = useState<SaveStatus | null>(null);
  // Client-only component (no SSR), so localStorage is available on first render.
  const [color, setColor] = useState<ShellColorId>(loadShellColor);

  const keyboardMask = useRef(0);
  const touchMask = useRef(0);
  const lastMask = useRef(0);
  /** Buttons held when a game resumed: kept from the game until released. */
  const suppressed = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const saveSync = useRef<SaveSync | null>(null);

  // Event handlers read the latest state from here: they run outside render, and must act
  // synchronously inside the user's gesture (the file picker and audio require it).
  const latest = useRef({ emulator, menu, library, game, running, color });
  useLayoutEffect(() => {
    latest.current = { emulator, menu, library, game, running, color };
  });

  const show = useCallback((screen: Screen, cursor = 0) => {
    latest.current.menu = { screen, cursor };
    setMenu({ screen, cursor });
  }, []);
  const setProgress = useCallback(
    (progress: number) => setMenu((m) => (m.screen.kind === "busy" ? { ...m, screen: { ...m.screen, progress } } : m)),
    [],
  );

  // --- Startup -----------------------------------------------------------------------

  useEffect(() => {
    installErrorCapture();
    let disposed = false;
    let created: Emulator | null = null;
    Emulator.create().then(
      (emu) => {
        created = emu;
        // StrictMode (dev) mounts twice: the first instance is already unmounted.
        if (disposed) return emu.dispose();
        setEmulator(emu);
        if (process.env.NODE_ENV === "development") Object.assign(globalThis, { __cartridge: emu });
        void registerServiceWorker(() => emu.loadedUrls());
        void requestPersistentStorage();
      },
      (error: unknown) => !disposed && setStartError(errorMessage(error)),
    );
    return () => {
      disposed = true;
      created?.dispose();
    };
  }, []);

  // --- Library and game flows -------------------------------------------------------

  const refreshLibrary = useCallback(async () => {
    setLibrary((lib) => ({ ...lib, loading: true }));
    let local: Awaited<ReturnType<typeof listLocalRoms>> = [];
    try {
      local = await listLocalRoms();
      // Show what's on the device right away; the bucket may be slow or unreachable.
      setLibrary((lib) => ({ ...lib, entries: mergeCatalog(null, local) }));
    } catch (error) {
      console.error("cartridge: couldn't read downloaded ROMs", error);
    }
    try {
      setLibrary({ entries: mergeCatalog(await fetchRemoteRoms(), local), loading: false, remoteError: null });
    } catch (error) {
      setLibrary({ entries: mergeCatalog(null, local), loading: false, remoteError: errorMessage(error) });
    }
  }, []);

  const resume = useCallback(async () => {
    const { emulator: emu, game: current } = latest.current;
    if (!emu || !current) return;
    suppressed.current = lastMask.current;
    emu.setButtons(0);
    saveSync.current?.resume();
    await emu.powerOn();
    setRunning(true);
  }, []);

  const pause = useCallback(async () => {
    const emu = latest.current.emulator;
    if (!emu) return;
    await emu.powerOff();
    emu.setButtons(0);
    setRunning(false);
    show({ kind: "home" });
    await saveSync.current?.pause();
  }, [show]);

  const play = useCallback(
    async (entry: CatalogEntry) => {
      const emu = latest.current.emulator;
      if (!emu) return;
      const fail = (detail: string) =>
        show({ kind: "message", title: "Can't play", detail, tone: "error", back: "games" });
      try {
        let bytes = await readLocalRom(entry.name);
        const downloaded = !bytes;
        if (!bytes) {
          show({ kind: "busy", title: "Downloading", detail: entry.title, progress: 0 });
          bytes = await downloadRom(entry.name, setProgress);
          show({ kind: "busy", title: "Saving", detail: "Keeping a copy on this device…", progress: null });
          await saveLocalRom(entry.name, bytes);
        }
        // Finish saving whatever was running before replacing it.
        await saveSync.current?.stop();
        saveSync.current = null;
        show({ kind: "busy", title: "Loading save", detail: entry.title, progress: null });
        const save = await loadSaveFor(entry.name);
        show({ kind: "busy", title: "Starting", detail: entry.title, progress: null });
        const info = await emu.loadRom(bytes, save.bytes);
        if (!info) {
          if (downloaded) await deleteLocalRom(entry.name).catch(() => {});
          return fail(`${entry.title} isn't a Game Boy, Game Boy Color or Game Boy Advance ROM.`);
        }
        saveSync.current = new SaveSync(emu, entry.name);
        saveSync.current.start(save.needsUpload);
        await markPlayed(entry.name).catch(() => {});
        setGame({ name: entry.name, title: entry.title, info });
        show({ kind: "home" });
        suppressed.current = lastMask.current;
        await emu.powerOn();
        setRunning(true);
        void refreshLibrary();
      } catch (error) {
        fail(errorMessage(error));
      }
    },
    [refreshLibrary, setProgress, show],
  );

  const upload = useCallback(
    async (file: File) => {
      const fail = (detail: string) =>
        show({ kind: "message", title: "Can't upload", detail, tone: "error", back: "upload" });
      const name = cleanRomName(file.name);
      if (!name) return fail(`“${file.name}” isn't a .gb, .gbc or .gba file.`);
      if (file.size > MAX_ROM_BYTES) return fail("That file is too big for a ROM.");
      show({ kind: "busy", title: "Uploading", detail: displayTitle(name), progress: 0 });
      try {
        const stored = await uploadRom(file, setProgress);
        await saveLocalRom(stored, new Uint8Array(await file.arrayBuffer())).catch((error: unknown) =>
          console.error("cartridge: uploaded, but couldn't keep a local copy", error),
        );
        await refreshLibrary();
        show({
          kind: "message",
          title: "Uploaded",
          detail: `${displayTitle(stored)} is in your library.`,
          tone: "info",
          back: "games",
        });
      } catch (error) {
        fail(errorMessage(error));
      }
    },
    [refreshLibrary, setProgress, show],
  );

  const runGameAction = useCallback(
    async (entry: CatalogEntry, action: GameAction) => {
      const toGame = () => {
        const index = latest.current.library.entries.findIndex((e) => e.name === entry.name);
        show({ kind: "games" }, Math.max(index, 0));
      };
      if (action === "remove-download") {
        await deleteLocalRom(entry.name).catch((error: unknown) => console.error("cartridge: remove failed", error));
        await refreshLibrary();
        return toGame();
      }
      show({ kind: "busy", title: "Deleting", detail: entry.title, progress: null });
      try {
        await deleteRemoteRom(entry.name);
        await deleteLocalRom(entry.name).catch(() => {});
        if (latest.current.game?.name === entry.name) {
          // Nothing left to resume. The save is kept, as for any deleted game.
          await saveSync.current?.stop();
          saveSync.current = null;
          setGame(null);
        }
        await refreshLibrary();
        show({
          kind: "message",
          title: "Deleted",
          detail: `${entry.title} is gone from your library.`,
          tone: "info",
          back: "games",
        });
      } catch (error) {
        show({ kind: "message", title: "Can't delete", detail: errorMessage(error), tone: "error", back: "games" });
      }
    },
    [refreshLibrary, show],
  );

  // --- Menu --------------------------------------------------------------------------

  const menuContext = (): MenuContext => {
    const { library: lib, game: loaded, running: isRunning, color: current } = latest.current;
    return { entries: lib.entries, pausedTitle: loaded && !isRunning ? loaded.title : null, color: current };
  };

  const logout = useCallback(async () => {
    show({ kind: "busy", title: "Logging out", detail: "Saving your game…", progress: null });
    const emu = latest.current.emulator;
    if (latest.current.running && emu) {
      await emu.powerOff();
      setRunning(false);
    }
    await saveSync.current?.stop();
    const response = await fetch("/api/logout", { method: "POST" }).catch(() => null);
    if (response?.ok) forgetAccount();
    if (!response?.ok) {
      show({
        kind: "message",
        title: "Can't log out",
        detail: "You're offline. Try again when connected.",
        tone: "error",
        back: "home",
      });
      return;
    }
    location.replace("/login");
  }, [show]);

  const runEffects = useCallback(
    (effects: MenuEffect[]) => {
      for (const effect of effects) {
        switch (effect.type) {
          case "resume":
            void resume();
            break;
          case "refreshLibrary":
            void refreshLibrary();
            break;
          case "play":
            void play(effect.entry);
            break;
          case "pickFile":
            fileInput.current?.click();
            break;
          case "gameAction":
            void runGameAction(effect.entry, effect.action);
            break;
          case "previewColor":
            setColor(effect.color);
            break;
          case "saveColor":
            saveShellColor(effect.color);
            setColor(effect.color);
            break;
          case "logout":
            void logout();
            break;
        }
      }
    },
    [logout, play, refreshLibrary, resume, runGameAction],
  );

  const apply = useCallback(
    ({ state, effects }: { state: MenuState; effects: MenuEffect[] }) => {
      latest.current.menu = state; // several inputs can arrive in one event
      setMenu(state);
      runEffects(effects);
    },
    [runEffects],
  );

  const dispatch = useCallback(
    (input: MenuInput) => apply(reduceMenu(latest.current.menu, input, menuContext())),
    [apply],
  );

  // --- Input -------------------------------------------------------------------------

  const update = useCallback(() => {
    const mask = keyboardMask.current | touchMask.current;
    setHeld(mask);
    const newly = pressed(lastMask.current, mask);
    lastMask.current = mask;
    const { emulator: emu, running: isRunning } = latest.current;
    if (isRunning && emu) {
      suppressed.current &= mask;
      emu.setButtons(mask & ~suppressed.current);
    } else {
      for (const input of menuInputs(newly)) dispatch(input);
    }
  }, [dispatch]);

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
    const unlock = () => latest.current.emulator?.unlockAudio();
    const onKey = (e: KeyboardEvent) => {
      unlock();
      if (e.key !== "Escape") return;
      if (latest.current.running) void pause();
      else dispatch("back");
    };
    const onVisibility = () => {
      const visible = document.visibilityState === "visible";
      void latest.current.emulator?.setPageVisible(visible);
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
  }, [dispatch, pause]);

  const onTouchMask = useCallback(
    (mask: number) => {
      touchMask.current = mask;
      update();
    },
    [update],
  );

  const onMenuButton = useCallback(() => {
    if (latest.current.running) void pause();
    else if (latest.current.game) void resume();
  }, [pause, resume]);

  // System Info shows live numbers (save sync, dropouts): refresh them while it's open.
  const onSystemScreen = menu.screen.kind === "system";
  useEffect(() => {
    if (!onSystemScreen) return;
    const tick = () => {
      setNow(Date.now());
      setSaveStatus(saveSync.current?.status ?? null);
      void estimateStorage().then(setStorage);
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [onSystemScreen]);

  // --- View --------------------------------------------------------------------------

  const view: MenuView = startError
    ? { kind: "message", title: "Can't start", detail: startError, tone: "error", hints: "Reload to retry" }
    : menuView(menu, {
        library,
        pausedTitle: game && !running ? game.title : null,
        online: navigator.onLine,
        systemRows: () =>
          systemRows({
            version: emulator?.version ?? null,
            audio: emulator?.audioInfo ?? null,
            audioDropouts: emulator?.audio.underruns ?? null,
            online: navigator.onLine,
            save: game ? saveStatus : null,
            onDevice: library.entries.filter((e) => e.local).length,
            storage,
            now,
          }),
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
            onTapItem={(index) => apply(tapItem(latest.current.menu, index, menuContext()))}
            onChooseFile={() => fileInput.current?.click()}
            onBack={() => dispatch("back")}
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
