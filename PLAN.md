# gamekid — Plan

A private web app for playing my own homebrew **Game Boy, Game Boy Color and Game Boy Advance** ROMs on realistic 3D handhelds, installed as a PWA on my iPhone.

## Decisions

| Area | Choice |
| --- | --- |
| Systems | GB (DMG), GBC, GBA. All three are first-class. |
| Emulator core | **mGBA** compiled to WASM with Emscripten. One accurate core that covers all three systems, with a built-in HLE BIOS so no Nintendo BIOS file is needed. |
| Core integration | Build `libmgba` myself and add a thin C glue layer over mGBA's `mCore` API. I won't use the prebuilt mGBA web frontend, because it owns the canvas and main loop, and this app needs a headless core in a worker. |
| Primary target | An iPhone PWA: touch first, keyboard/gamepad as extras |
| Shells | Two 3D shells in React Three Fiber, chosen automatically from the ROM: a **portrait GBC-style** shell for GB/GBC and a **landscape GBA-style** shell for GBA |
| Hosting/auth | Decide later. Build on localhost (plus LAN/tunnel HTTPS for phone testing) |
| Stack | Vite + React + TypeScript, bun, Comlink, Web Worker, AudioWorklet |
| Styling | **StyleX** for all DOM UI: menus, ROM library, power switch, touch overlays, hints. It compiles to atomic CSS through the Vite plugin, so it costs nothing at runtime. The 3D shells get their look from 3D materials, not CSS. |
| Caching | Load fast after the first visit: a service worker precaches everything, assets are fingerprinted and cached forever, ROMs live in OPFS, and the last session resumes instantly. See **Caching & fast loads** below. |

### Per-system facts the code has to respect

| | GB / GBC | GBA |
| --- | --- | --- |
| Screen | 160×144 | 240×160 |
| Frame | 70,224 cycles @ 4.19 MHz (~59.73 fps) | 280,896 cycles @ 16.78 MHz (~59.73 fps) |
| Buttons | D-pad, A, B, Start, Select | D-pad, A, B, Start, Select, **L, R** |
| Saves | Battery SRAM (MBC-dependent), RTC on some carts | SRAM / Flash 64K/128K / EEPROM, detected by mGBA, plus RTC |
| Colour | GBC LCD correction; DMG shown as a green or grey palette | GBA LCD correction (darker, lower contrast) |

How the system is detected: mGBA picks the platform from the ROM. A `.gb` ROM without the CGB flag runs as DMG, unless I choose to force GBC mode for that ROM.

## Architecture

```
┌──────────────── main thread ────────────────┐      ┌──────── worker ────────┐
│ React app                                   │      │ mGBA core (WASM)       │
│  ├─ R3F scene: GBC or GBA shell + screen    │◀─SAB─│  writes RGBA frames    │
│  │    screen = ShaderMaterial(frame texture)│      │  (max 240×160)         │
│  ├─ Input: touch hit areas / keys / gamepad │─────▶│  setButtons(mask)      │
│  └─ Storage: IndexedDB (ROMs, saves, states)│◀────▶│  saves, states, RTC    │
└─────────────────────────────────────────────┘      │                        │
┌──────────── AudioWorklet ────────────┐             │  runs frames, paced by │
│ pulls samples from an SAB ring buffer│◀────SAB─────│  the audio buffer fill │
└──────────────────────────────────────┘             └────────────────────────┘
```

**Core API (the only contract between the halves):**
```ts
loadRom(bytes, name) → { platform: 'gb' | 'gbc' | 'gba', width, height, title }
runFrame()
setButtons(mask)            // bits: A B Select Start Right Left Up Down R L
getSave() / setSave(bytes)  // whatever save type the cart uses
saveState() / loadState(bytes)
reset()
```
Everything specific to mGBA stays behind this API. Frame size and platform come back from `loadRom`, so the shell, the shader and the input layer all switch based on them.

**Shared memory:** the frame buffer is sized for the largest screen (240×160×4). The audio ring buffer is also a SharedArrayBuffer. Both need COOP/COEP headers everywhere (Vite dev server, preview, and later the host).

**Timing:** the audio clock sets the pace. The worker runs whole frames (~59.73 fps on every system) and nudges its speed up or down to keep the audio ring buffer about half full. mGBA's blip buffer resamples to the AudioContext rate (usually 48 kHz on iOS). `requestAnimationFrame` (driven by R3F's render loop) only uploads and draws the newest frame.

## Caching & fast loads

Goal: the first visit downloads everything once. Every later launch, including offline, starts from local storage with **zero network requests on the critical path**, and the last game resumes in well under a second.

| Asset | Where it lives | Strategy |
| --- | --- | --- |
| `index.html` | Service worker precache | Served from the cache instantly; a new service worker installs in the background and the app offers "Update ready" |
| JS / CSS (incl. StyleX output) | Precache | Vite gives each file a content hash in its name. The host serves them with `Cache-Control: public, max-age=31536000, immutable` |
| mGBA `.wasm` + glue `.js` | Precache | Content-hashed. Loaded with `WebAssembly.compileStreaming`, so the browser compiles it while it downloads and can reuse its cache of compiled code. Start loading it before React renders. |
| Shell models (GLB) | Precache | Meshopt/Draco-compressed GLB, content-hashed. The current shell loads first; the other one is preloaded when the app is idle with `useGLTF.preload`. |
| Textures | Precache | KTX2 (Basis) compressed textures, which stay compressed on the GPU and upload fast. One small prefiltered environment map. |
| ROMs | **OPFS** (bytes) + IndexedDB (metadata) | The worker reads ROM bytes straight from OPFS (sync access handle), so nothing is copied through the main thread. GBA ROMs can be up to 32 MB, too big to keep in IndexedDB comfortably. |
| Cart saves / RTC | IndexedDB | Small and written often; flushed per the save rules in phase 4 |
| Save states + thumbnails | IndexedDB | Per ROM per slot, plus a small screenshot for each slot |
| Resume state | IndexedDB | A save state written automatically on `pagehide`/`visibilitychange`, so the next launch picks up exactly where I left off |

**Startup path (warm):**
1. The service worker serves `index.html` and the hashed assets from its cache.
2. In parallel: compile the WASM (`compileStreaming` from the cache), start the worker, open IndexedDB/OPFS, and start loading the last-used shell GLB.
3. The worker loads the last ROM from OPFS, then the resume state.
4. The shell renders and the screen shows the resumed frame, paused. Tapping the power switch unlocks audio and runs.

**Details to get right:**
- **COOP/COEP with the service worker:** cached responses must keep their `Cross-Origin-Opener-Policy` / `Cross-Origin-Embedder-Policy` headers (store them from the network with the headers, or add them back in the SW `fetch` handler), otherwise `crossOriginIsolated` breaks on cached loads. Test this explicitly.
- **Persistent storage:** call `navigator.storage.persist()` on first run, and show how much space is used (`navigator.storage.estimate()`) in the library. On iOS, an installed home-screen PWA is exempt from Safari's 7-day storage eviction; a plain Safari tab is not.
- **ROM deduplication:** key ROMs by SHA-1 so re-importing the same file costs nothing, and saves follow the ROM even if I rename the file.
- **No ROMs in the service worker or HTTP cache.** They only come from my device, never from the server.
- **Build-time budgets:** fail the build if the entry JS gets too big (~150 KB gzip, not counting three.js chunks that load separately), or if a shell GLB is over ~3 MB.
- **Cache versioning:** Workbox revision hashes in the precache manifest; old caches are cleared on `activate`. Code that reads saves and save states checks a schema version in IndexedDB before using them.

## Repo layout

```
src/
  core/        worker.ts, core API types, mGBA wrapper (JS side)
  audio/       worklet.ts, ring buffer
  input/       button mask, keyboard, gamepad, touch handling
  device/
    gbc/       portrait shell scene + button layout
    gba/       landscape shell scene + button layout (incl. L/R)
    shared/    materials, lighting, Screen, DeviceSwitcher
  screen/      LCD shaders: colour correction per system, pixel grid, ghosting
  storage/     OPFS (ROM bytes), IndexedDB (metadata, saves, states, resume)
  sw/          service worker: precache, COOP/COEP header preservation, update flow
  ui/          power switch, ROM library/picker, menu (StyleX)
  styles/      StyleX tokens (defineVars): colours, spacing, type, motion
native/
  glue.c       thin C API over mGBA's mCore, exported to JS
vendor/mgba/   git submodule (pinned tag)
scripts/
  build-core.sh  emcmake/emmake libmgba (GB+GBA, no frontends/SDL/Qt/ffmpeg) + glue → public/core/
test-roms/     sources for gamekid's own input-test ROMs (GB/GBC asm, GBA ARM asm)
roms/          built test ROMs + my own ROMs (gitignored)
```

## Phases

### 0. Setup
- Vite + React + TS project, COOP/COEP headers in `server.headers` and `preview.headers`.
- StyleX set up through its Vite plugin, with a `tokens.stylex.ts` theme file and the StyleX ESLint plugin.
- Install Emscripten (`brew install emscripten` or emsdk). Add mGBA as a submodule pinned to a release tag.
- `scripts/build-core.sh`: build libmgba with every frontend and optional dependency off (no Qt, SDL, ffmpeg, Lua, debuggers, or libpng/zlib unless needed), then compile `native/glue.c` with `-sMODULARIZE -sEXPORT_ES6` and keep the build small.
- Test ROMs: build tiny ones for each system (`make test-roms`). GB/GBC with RGBDS; GBA hand-written ARM assembled with Homebrew LLVM (`llvm-mc`), so devkitARM isn't needed until I write real GBA games.
- **Done when:** `make dev` serves a cross-origin-isolated page, and the WASM core loads and reports its version.

### 1. Boot ROMs (main thread, plain canvas)
- Load the core on the main thread, pick a ROM file, run frames on rAF, and draw with `putImageData` at whatever size `loadRom` reports.
- Keyboard input for all 10 buttons.
- **Done when:** a DMG, a GBC and a GBA test ROM all boot and respond to keys on desktop.

### 2. Worker + audio timing
- Move the core into a worker (Comlink for control calls, SABs for frames and audio).
- AudioWorklet + ring buffer; the worker paces itself on the buffer fill level.
- A "power switch" tap starts the AudioContext (iOS requirement).
- **Done when:** sound is clean for 10+ minutes on a 120 Hz screen with no drift or crackle, for both a GB and a GBA game.

### 3. Phone testing loop (do this early)
- HTTPS on the LAN with mkcert (`make dev-lan`), so the iPhone gets SAB and audio. LAN-only on purpose: a public tunnel would expose the dev server, including `roms/`.
- On-device **Diagnostics** panel (the phone has no console): capability checks, audio state, captured errors, a benchmark of the loaded ROM, and in dev one-tap loading of the test ROMs.

**Phone setup (once):**
1. `open "$(mkcert -CAROOT)"` and AirDrop `rootCA.pem` to the iPhone.
2. iPhone: Settings → Profile Downloaded → Install.
3. iPhone: Settings → General → About → Certificate Trust Settings → turn on full trust for the mkcert root.
4. On the Mac, run `make dev-lan` (instead of `make dev`; Vite allows one dev server per project) and open the printed `https://<LAN IP>:5173` or `https://<LocalHostName>.local:5173` in Safari on the iPhone.
- Check `crossOriginIsolated` on iOS Safari, audio unlock, and **GBA performance**. GBA is about 4× the CPU work of GB, and WASM has no JIT, so check for frame drops and battery drain.
- **Done when:** phase 2 runs at full speed on the iPhone for all three systems.

### 4. Saves
- ROM bytes stored in OPFS, keyed by SHA-1, with metadata in IndexedDB. A library list with a system badge on each. The worker reads ROMs straight from OPFS.
- `navigator.storage.persist()`, and a readout of storage used.
- Auto resume state on `pagehide`, restored on the next launch.
- Flush the cart save every ~5 s when it has changed, on `visibilitychange`/`pagehide`, and on power-off. Covers every GBA save type through mGBA's save-data API, plus RTC state.
- Save states: slots per ROM, stored in IndexedDB.
- Import/export `.sav` files so saves can move to and from other emulators or flash carts.
- **Done when:** killing the app mid-game loses at most a few seconds of save, on both GB and GBA, and relaunching resumes the same moment.

### 5. 3D devices (R3F)
- **Two original shells**, modelled in Blender and exported as GLB:
  - **GBC-style (portrait):** body, bezel, glass, D-pad, A, B, Start, Select, power switch.
  - **GBA-style (landscape):** the same parts, plus L/R shoulder buttons on the top edge.
  - Use grey-box primitive versions of both until the real models exist.
- **DeviceSwitcher:** the platform from `loadRom` picks the shell. Animate the swap (fade, or a cartridge-insert moment). Landscape on the phone for GBA: request orientation lock where it's supported, otherwise show a "rotate your phone" hint.
- **Materials:** shared physically based (PBR) plastic with a little clearcoat, colour variants for each shell, rubber Start/Select, a glass layer with reflections from an environment map.
- **Screen shader** with options per system:
  - GBC colour correction or GBA colour correction (the GBA screen had no backlight, so its colours look darker and duller).
  - DMG run on the GBC shell: choose a palette (the GBC's built-in palettes, or classic green).
  - A faint pixel grid (screen-door effect), slight ghosting by blending with the last frame, and a glass reflection layer.
- **Camera:** fixed and front-on for each shell, sized to fill the phone (portrait for GBC, landscape for GBA). Optional gentle tilt from `DeviceOrientationEvent`, with the permission asked on the power-switch tap.
- **Asset pipeline:** `gltf-transform` script exporting each shell as a meshopt-compressed GLB with KTX2 textures and a content hash in the filename; the active shell loads first and the other is preloaded when idle.
- **Performance budget:** a steady 60 fps on the iPhone alongside the GBA core. Cap the device pixel ratio at about 2, use one environment map, bake ambient occlusion instead of real-time shadows, render only when needed.
- **Done when:** a game from each system is fully playable through its shell on the phone.

### 6. Input on the 3D devices
- Hit areas projected from each shell's 3D button positions to screen space, as invisible DOM overlays. Each shell has its own layout; L/R exist only on the GBA shell.
- The D-pad is one pointer region resolved into 8 directions by angle, so a thumb can slide between them without lifting. A/B allow pressing both at once; L/R can be held while using the D-pad and face buttons.
- Animate the button meshes being pressed. `navigator.vibrate` where it's supported (not on iOS).
- Gamepad API (shoulder buttons map to L/R) + keyboard for desktop.
- **Done when:** fast D-pad play feels right with two thumbs on both shells, and L/R work while holding other buttons.

### 7. PWA
- Manifest, icons, standalone display, and a `vite-plugin-pwa` service worker (`injectManifest` mode, so I write the SW myself) that precaches the app shell, WASM, GLBs, textures and env map, and keeps the COOP/COEP headers on cached responses.
- An "Update ready" prompt when a new version installs. Old caches are cleared on activate.
- Long-lived `immutable` cache headers on hashed assets; `no-cache` on `index.html` and the SW file.
- Orientation: the manifest is set to `any`, and the app shows a hint per shell (iOS ignores orientation locks in most cases).
- Handle safe areas (notch, home indicator) in both orientations, stop pull-to-refresh, scrolling and zoom, and prevent long-press selection.
- **Done when:** the home-screen app launches offline and plays all three systems; a warm launch makes no network requests on the critical path and resumes the last game in under 1 s on the iPhone.

### 8. Deploy + auth (decide here)
- Static host with COOP/COEP headers set.
- Auth options: Cloudflare Access (test the iOS standalone login first and exempt the manifest and icons), or a simple password gate in the app. The deployed site never contains ROMs.

### Later / nice to have
- Fast-forward, rewind, a screenshot button.
- Shell colour picker, cartridge-insert animation, a DMG-style third shell for original GB games.
- Super Game Boy borders/palettes for GB games that support them (mGBA supports SGB).
- Per-ROM settings: forced GB/GBC mode, palette, colour-correction strength.

## Risks to check early
1. **SAB + COOP/COEP on iOS standalone PWA:** confirm in phase 3, before any 3D work.
2. **GBA speed on iPhone in WASM:** mGBA's interpreter with no JIT. Profile in phase 3; fallbacks are building with `-O3` and WASM SIMD, and frame-skipping the render (never the emulation).
3. **Building mGBA with Emscripten:** turning off the frontends and optional dependencies cleanly in CMake may need small patches. Keep any patches in `native/patches/`.
4. **Audio unlock and pacing on iOS:** the AudioContext sample rate is often 48 kHz; let mGBA's blip buffer resample to it.
5. **R3F performance** with the GBA core running at the same time: profile the grey-box shells in phase 5 before detailing.
6. **Multi-touch over a WebGL canvas:** overlay hit areas avoid most problems with mapping touches onto 3D buttons.
7. **Service worker vs cross-origin isolation:** a cached `index.html` without COOP/COEP silently disables SharedArrayBuffer. Add a startup check that shows an error when `crossOriginIsolated` is false.
8. **mGBA is MPL-2.0:** fine for private use. Keep my changes to its files in the patches folder.
