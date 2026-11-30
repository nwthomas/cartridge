import * as Comlink from "comlink";
import { loadCore, type Core } from "./mgba";
import { AudioRing, Controls, FrameBuffer, type SharedBuffers } from "./shared";
import { FRAMES_PER_SECOND, type RomInfo } from "./types";

// With audio on, the worklet's consumption is the clock: a frame runs whenever the ring
// drops below TARGET_LATENCY_S. With audio off, frames follow the wall clock.
const TARGET_LATENCY_S = 0.06;
const FRAME_MS = 1000 / FRAMES_PER_SECOND;
const MAX_FRAMES_PER_TICK = 4;
const TICK_MS = 2;
const AUDIO_STALL_MS = 300;

let core: Core | null = null;
let frames: FrameBuffer;
let audio: AudioRing;
let controls: Controls;

let loaded = false;
let running = false;
let sampleRate: number | null = null;
let lastTick = 0;
let wallClockDebt = 0;
let lastRead = 0;
let lastDrain = 0;
let stalled = false;
let lastSaveHash = 0;
let timer: ReturnType<typeof setTimeout> | null = null;

function hashBytes(bytes: Uint8Array | null): number {
  if (!bytes) return 0;
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i], 0x01000193);
  return h >>> 0 || 1;
}

function step(): void {
  const c = core!;
  c.setButtons(controls.buttons);
  c.runFrame();
  const f = c.frame();
  frames.publish(f.pixels, f.stride, f.width, f.height);
  const { samples, frames: n } = c.pullAudio();
  if (sampleRate !== null) audio.write(samples, n);
}

function schedule(): void {
  if (timer !== null || !loaded || !running) return;
  timer = setTimeout(() => {
    timer = null;
    tick();
  }, TICK_MS);
}

function tick(): void {
  const now = performance.now();
  if (loaded && running) {
    let ran = 0;
    const read = audio.readPosition();
    if (read !== lastRead) {
      lastRead = read;
      lastDrain = now;
      if (stalled) {
        stalled = false;
        audio.clear();
      }
    } else if (sampleRate !== null && now - lastDrain > AUDIO_STALL_MS) {
      stalled = true;
    }
    if (sampleRate !== null && !stalled) {
      const target = Math.min(audio.capacity / 2, sampleRate * TARGET_LATENCY_S);
      while (audio.available() < target && ran < MAX_FRAMES_PER_TICK) {
        step();
        ran++;
      }
      wallClockDebt = 0;
    } else {
      wallClockDebt += Math.min(now - lastTick, 250);
      while (wallClockDebt >= FRAME_MS && ran < MAX_FRAMES_PER_TICK) {
        step();
        wallClockDebt -= FRAME_MS;
        ran++;
      }
      if (ran === MAX_FRAMES_PER_TICK) wallClockDebt = 0;
    }
  }
  lastTick = now;
  schedule();
}

const api = {
  async init(buffers: SharedBuffers): Promise<{ version: string }> {
    core = await loadCore();
    frames = new FrameBuffer(buffers.frames);
    audio = new AudioRing(buffers.audio);
    controls = new Controls(buffers.controls);
    core.initAudio(48000);
    return { version: core.version };
  },

  loadRom(bytes: Uint8Array, save: Uint8Array | null): RomInfo | null {
    running = false;
    const info = core!.loadRom(bytes, save);
    lastSaveHash = hashBytes(core!.cloneSave());
    loaded = info !== null;
    audio.clear();
    if (info) {
      core!.runFrame();
      const f = core!.frame();
      frames.publish(f.pixels, f.stride, f.width, f.height);
      core!.pullAudio();
    }
    return info;
  },

  setRunning(on: boolean): void {
    running = on;
    wallClockDebt = 0;
    lastTick = lastDrain = performance.now();
    if (on) schedule();
    else audio.clear();
  },

  setAudio(rate: number | null): void {
    if (rate !== null && rate !== sampleRate) core!.initAudio(rate);
    sampleRate = rate;
    audio.setMaxLatency(rate === null ? 0 : 2 * Math.round(Math.min(audio.capacity / 2, rate * TARGET_LATENCY_S)));
    stalled = false;
    lastDrain = performance.now();
    audio.clear();
    audio.resetStats();
  },

  takeSave(): Uint8Array | null {
    if (!loaded) return null;
    const save = core!.cloneSave();
    const hash = hashBytes(save);
    if (!save || hash === lastSaveHash) return null;
    lastSaveHash = hash;
    return Comlink.transfer(save, [save.buffer]);
  },

  loadedUrls(): string[] {
    return [self.location.href, ...performance.getEntriesByType("resource").map((e) => e.name)];
  },
};

export type EmulatorWorkerApi = typeof api;

Comlink.expose(api);
