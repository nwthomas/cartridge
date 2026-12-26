"use client";

import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState } from "react";
import { Emulator } from "../core/emulator";
import { errorMessage } from "../errors";
import { mergeCatalog, type CatalogEntry } from "../library/catalog";
import { GameSession } from "../library/game-session";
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
import { loadSaveFor, type SaveStatus } from "../library/save-sync";
import { loadShellColor, saveShellColor, type ShellColorId } from "../menu/colors";
import type { GameAction } from "../menu/game-options";
import { menuInputs, pressed, type MenuInput } from "../menu/navigation";
import {
  initialMenu,
  reduceMenu,
  gamesScreen,
  tapItem,
  type MenuContext,
  type MenuEffect,
  type MenuState,
  type Screen,
} from "../menu/state";
import { menuView, systemRows, type Library, type MenuView } from "../menu/views";
import { registerServiceWorker } from "../pwa/register";
import { Console } from "./Console";
import { ScreenMenu } from "./ScreenMenu";
import { useButtons } from "./useButtons";

export function App() {
  const [emulator, setEmulator] = useState<Emulator | null>(null);
  const [session, setSession] = useState<GameSession | null>(null);
  const [, sessionChanged] = useReducer((n: number) => n + 1, 0);
  const [startError, setStartError] = useState<string | null>(null);
  const [menu, setMenu] = useState<MenuState>(initialMenu);
  const [library, setLibrary] = useState<Library>({ entries: [], loading: false, remoteError: null });
  const [storage, setStorage] = useState<{ usage: number; quota: number } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [saveStatus, setSaveStatus] = useState<SaveStatus | null>(null);
  const [color, setColor] = useState<ShellColorId>(loadShellColor);
  const fileInput = useRef<HTMLInputElement>(null);

  // Handlers must act synchronously inside the user's gesture (file picker, audio), so
  // they read the latest state from here rather than from a render's closure.
  const latest = useRef({ session, menu, library, color });
  useLayoutEffect(() => {
    latest.current = { session, menu, library, color };
  });

  const show = useCallback((screen: Screen, cursor = 0) => {
    latest.current.menu = { screen, cursor };
    setMenu({ screen, cursor });
  }, []);
  const setProgress = useCallback(
    (progress: number) => setMenu((m) => (m.screen.kind === "busy" ? { ...m, screen: { ...m.screen, progress } } : m)),
    [],
  );

  useEffect(() => {
    let disposed = false;
    let created: Emulator | null = null;
    Emulator.create().then(
      (emu) => {
        created = emu;
        // StrictMode mounts twice in development.
        if (disposed) return emu.dispose();
        setEmulator(emu);
        setSession(new GameSession(emu, sessionChanged));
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

  const refreshLibrary = useCallback(async (fresh = false) => {
    setLibrary((lib) => ({ ...lib, loading: true }));
    let local: Awaited<ReturnType<typeof listLocalRoms>> = [];
    try {
      local = await listLocalRoms();
      setLibrary((lib) => ({ ...lib, entries: mergeCatalog(null, local) }));
    } catch (error) {
      console.error("cartridge: couldn't read downloaded ROMs", error);
    }
    try {
      setLibrary({ entries: mergeCatalog(await fetchRemoteRoms(fresh), local), loading: false, remoteError: null });
    } catch (error) {
      setLibrary({ entries: mergeCatalog(null, local), loading: false, remoteError: errorMessage(error) });
    }
  }, []);

  const pause = useCallback(async () => {
    show({ kind: "home" });
    await latest.current.session?.pause();
  }, [show]);

  const play = useCallback(
    async (entry: CatalogEntry) => {
      const current = latest.current.session;
      if (!current) return;
      const fail = (detail: string) =>
        show({ kind: "message", title: "Can't play", detail, tone: "error", back: "games" });
      try {
        // Eject first: the old save hits storage before this game's save
        // lookup starts, and the lookup's network wait overlaps the download.
        await current.eject();
        const savePromise = loadSaveFor(entry.name);
        // A stale local copy (its file moved or was deleted) reads as missing;
        // the download path below replaces it.
        let bytes = await readLocalRom(entry.name).catch(() => null);
        const downloaded = !bytes;
        if (!bytes) {
          show({ kind: "busy", title: "Downloading", detail: entry.title, progress: 0 });
          bytes = await downloadRom(entry.name, setProgress);
          show({ kind: "busy", title: "Saving", detail: "Keeping a copy on this device…", progress: null });
          // A local copy is a convenience, not a prerequisite: play anyway
          // when the device is out of space.
          await saveLocalRom(entry.name, bytes).catch((error: unknown) =>
            console.error("cartridge: couldn't keep a local copy", error),
          );
        }
        show({ kind: "busy", title: "Loading save", detail: entry.title, progress: null });
        const save = await savePromise;
        show({ kind: "busy", title: "Starting", detail: entry.title, progress: null });
        if (!(await current.insert(entry.name, entry.title, bytes, save))) {
          if (downloaded) await deleteLocalRom(entry.name).catch(() => {});
          return fail(`${entry.title} isn't a Game Boy, Game Boy Color or Game Boy Advance ROM.`);
        }
        await markPlayed(entry.name).catch(() => {});
        // Only lastPlayedAt changed, and we know its value: update the entry
        // in place instead of re-listing the whole library over the network.
        setLibrary((lib) => ({
          ...lib,
          entries: lib.entries.map((e) => (e.name === entry.name ? { ...e, lastPlayedAt: Date.now() } : e)),
        }));
        show({ kind: "home" });
        await current.resume();
      } catch (error) {
        fail(errorMessage(error));
      }
    },
    [setProgress, show],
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
        // Store the File itself: the browser keeps it out of line on disk, so
        // a big ROM isn't copied into memory just to be cached.
        await saveLocalRom(stored, file).catch((error: unknown) =>
          console.error("cartridge: uploaded, but couldn't keep a local copy", error),
        );
        await refreshLibrary(true);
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

  const menuContext = (): MenuContext => {
    const { session: current, library: lib, color: shell } = latest.current;
    return { entries: lib.entries, pausedTitle: pausedTitle(current), color: shell };
  };

  const runGameAction = useCallback(
    async (entry: CatalogEntry, action: GameAction) => {
      const back = () => {
        const { screen, cursor } = gamesScreen(menuContext(), entry).state;
        show(screen, cursor);
      };
      if (action === "remove-download") {
        await deleteLocalRom(entry.name).catch((error: unknown) => console.error("cartridge: remove failed", error));
        await refreshLibrary();
        return back();
      }
      show({ kind: "busy", title: "Deleting", detail: entry.title, progress: null });
      try {
        await deleteRemoteRom(entry.name);
        await deleteLocalRom(entry.name).catch(() => {});
        const current = latest.current.session;
        if (current?.game?.name === entry.name) await current.eject();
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

  const logout = useCallback(async () => {
    show({ kind: "busy", title: "Logging out", detail: "Saving your game…", progress: null });
    await latest.current.session?.eject();
    const response = await fetch("/api/logout", { method: "POST" }).catch(() => null);
    if (response?.ok) {
      forgetAccount();
      location.replace("/login");
    } else {
      show({
        kind: "message",
        title: "Can't log out",
        detail: "You're offline. Try again when connected.",
        tone: "error",
        back: "home",
      });
    }
  }, [show]);

  const runEffects = useCallback(
    (effects: MenuEffect[]) => {
      for (const effect of effects) {
        switch (effect.type) {
          case "resume":
            void latest.current.session?.resume();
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
    [logout, play, refreshLibrary, runGameAction],
  );

  const apply = useCallback(
    ({ state, effects }: { state: MenuState; effects: MenuEffect[] }) => {
      latest.current.menu = state;
      setMenu(state);
      runEffects(effects);
    },
    [runEffects],
  );

  const dispatch = useCallback(
    (input: MenuInput) => apply(reduceMenu(latest.current.menu, input, menuContext())),
    [apply],
  );

  const { held, onTouchMask } = useButtons((mask, previous) => {
    if (latest.current.session?.setButtons(mask)) return;
    for (const input of menuInputs(pressed(previous, mask))) dispatch(input);
  });

  useEffect(() => {
    // iOS only starts audio inside a gesture.
    const unlock = () => emulator?.unlockAudio();
    const onKey = (e: KeyboardEvent) => {
      unlock();
      if (e.key !== "Escape") return;
      if (session?.running) void pause();
      else dispatch("back");
    };
    const onVisibility = () => {
      const visible = document.visibilityState === "visible";
      void emulator?.setPageVisible(visible);
      // iOS may never wake a backgrounded app.
      if (!visible) void session?.flushSave();
    };
    const onPageHide = () => {
      void session?.flushSave();
      // The page may live on in the back/forward cache: let go of the phone's media card.
      emulator?.releaseAudio();
    };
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
  }, [dispatch, emulator, pause, session]);

  const onMenuButton = useCallback(() => {
    if (session?.running) void pause();
    else void session?.resume();
  }, [pause, session]);

  const onSystemScreen = menu.screen.kind === "system";
  useEffect(() => {
    if (!onSystemScreen) return;
    let ticks = 0;
    const tick = () => {
      setNow(Date.now());
      setSaveStatus(latest.current.session?.saveStatus ?? null);
      // The estimate reads from disk; a few seconds apart is plenty.
      if (ticks++ % 5 === 0) void estimateStorage().then(setStorage);
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [onSystemScreen]);

  const game = session?.game ?? null;
  const running = session?.running ?? false;
  const view: MenuView = startError
    ? { kind: "message", title: "Can't start", detail: startError, tone: "error", hints: "Reload to retry" }
    : menuView(menu, {
        library,
        pausedTitle: pausedTitle(session),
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
      {/* No `accept`: iOS greys out file types it doesn't know (.gba). */}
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

function pausedTitle(session: GameSession | null): string | null {
  return session?.game && !session.running ? session.game.title : null;
}
