import * as Comlink from "comlink";
import { PROCESSOR_NAME, type ProcessorOptions } from "../audio/protocol";
import { AudioRing, Controls, FrameBuffer } from "./shared";
import type { ButtonMask, RomInfo } from "./types";
import type { EmulatorWorkerApi } from "./worker";

/** ~170 ms at 48 kHz: room for the target latency plus a few frames of slack. */
const AUDIO_RING_FRAMES = 8192;
/** Mirrors the worker's TARGET_LATENCY_S: how much audio it keeps queued. */
const TARGET_LATENCY_MS = 60;

/** Bundled from src/audio/worklet.ts by `bun run build:worklet`. */
const WORKLET_URL = "/audio-worklet.js";

export class Emulator {
  readonly frames = FrameBuffer.create();
  readonly audio = AudioRing.create(AUDIO_RING_FRAMES);
  private readonly controls = Controls.create();
  private readonly worker: Comlink.Remote<EmulatorWorkerApi>;
  private readonly thread: Worker;
  private readonly workerFailed: Promise<never>;
  private context: AudioContext | null = null;
  private audioAttached = false;
  private attaching: Promise<void> | null = null;
  private poweredOn = false;
  version = "";

  private constructor() {
    const worker = new Worker(new URL("./worker.ts", import.meta.url), {
      type: "module",
      name: "emulator",
    });
    this.thread = worker;
    this.worker = Comlink.wrap<EmulatorWorkerApi>(worker);
    // A worker whose script fails to load never answers Comlink calls; turn that into an error.
    this.workerFailed = new Promise((_, reject) =>
      worker.addEventListener(
        "error",
        (e) => reject(new Error(`Emulator worker failed to start: ${e.message || "script error"}`)),
        { once: true },
      ),
    );
  }

  static async create(): Promise<Emulator> {
    const emulator = new Emulator();
    const init = emulator.worker.init({
      frames: emulator.frames.sab,
      audio: emulator.audio.sab,
      controls: emulator.controls.sab,
    });
    try {
      const { version } = await Promise.race([init, emulator.workerFailed]);
      emulator.version = version;
      return emulator;
    } catch (error) {
      emulator.dispose();
      throw error;
    }
  }

  /** Stops the worker and audio for good (e.g. when the component that created it unmounts). */
  dispose(): void {
    this.poweredOn = false;
    this.thread.terminate();
    void this.context?.close().catch(() => {});
    this.context = null;
  }

  get isOn(): boolean {
    return this.poweredOn;
  }

  get sampleRate(): number | null {
    // Only with the worklet consuming: otherwise the ring would fill and stall the game.
    return this.audioAttached && this.context?.state === "running" ? this.context.sampleRate : null;
  }

  /** Loads a ROM, powered off. The bytes are transferred to the worker. */
  async loadRom(bytes: Uint8Array, save: Uint8Array | null = null): Promise<RomInfo | null> {
    this.poweredOn = false;
    const transfers = save ? [bytes.buffer, save.buffer] : [bytes.buffer];
    return this.worker.loadRom(Comlink.transfer(bytes, transfers), save);
  }

  /** The game's save if it changed since the last call, else null. */
  takeSave(): Promise<Uint8Array | null> {
    return this.worker.takeSave();
  }

  setButtons(mask: ButtonMask): void {
    this.controls.buttons = mask;
  }

  /**
   * Starts (or resumes) audio output. Call it from user gestures (any tap or key): iOS
   * only lets audio start inside one, and the game itself usually starts later, after
   * a download. Cheap and safe to call repeatedly.
   */
  unlockAudio(): void {
    try {
      if (this.context?.state === "closed") {
        // iOS can close the context while the phone sleeps: start over with a new one.
        this.context = null;
        this.attaching = null;
        this.audioAttached = false;
      }
      const context = (this.context ??= new AudioContext({ latencyHint: "interactive" }));
      if (context.state !== "running") context.resume().catch(() => {});
      // iOS: play through the ring/silent switch, like a game would.
      const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
      if (session && session.type !== "playback") session.type = "playback";
      this.attaching ??= this.attachAudio(context);
    } catch (error) {
      console.error("cartridge: no AudioContext, running without sound", error);
    }
  }

  /** Runs the loaded game. With audio unlocked it's paced by the audio clock, otherwise by the wall clock. */
  async powerOn(): Promise<void> {
    this.unlockAudio();
    this.poweredOn = true;
    await this.worker.setRunning(true);
    await this.syncAudio();
  }

  /** Pauses the game. Audio stays unlocked (silent), so powering on later needs no gesture. */
  async powerOff(): Promise<void> {
    this.poweredOn = false;
    await this.worker.setRunning(false);
  }

  async setPageVisible(visible: boolean): Promise<void> {
    if (!this.poweredOn) return;
    if (visible) {
      // Outside a gesture, resume() can stay pending (iOS): run on the wall clock
      // meanwhile; the statechange listener moves back to the audio clock.
      this.context?.resume().catch(() => {});
      await this.syncAudio();
      await this.worker.setRunning(true);
    } else {
      await this.worker.setRunning(false);
      await this.context?.suspend();
    }
  }

  loadedUrls(): Promise<string[]> {
    return this.worker.loadedUrls();
  }

  benchmark(frames = 600): Promise<{ msPerFrame: number; speed: number } | null> {
    return this.worker.benchmark(frames);
  }

  get audioInfo(): {
    state: AudioContextState;
    sampleRate: number;
    baseLatency: number;
    delayMs: number | null;
  } | null {
    const c = this.context;
    return c
      ? { state: c.state, sampleRate: c.sampleRate, baseLatency: c.baseLatency, delayMs: this.outputDelayMs(c) }
      : null;
  }

  /**
   * How long after the game makes a sound it's heard: the ring's target plus how far the
   * audio graph renders ahead of what's reaching the speaker (output buffers, Bluetooth, AirPlay).
   */
  private outputDelayMs(c: AudioContext): number | null {
    const stamp = c.state === "running" ? c.getOutputTimestamp?.() : undefined;
    if (!stamp?.performanceTime || stamp.contextTime === undefined) return null;
    const audibleNow = stamp.contextTime + (performance.now() - stamp.performanceTime) / 1000;
    return (c.currentTime - audibleNow) * 1000 + TARGET_LATENCY_MS;
  }

  private async attachAudio(context: AudioContext): Promise<void> {
    try {
      await context.audioWorklet.addModule(WORKLET_URL);
      const processorOptions: ProcessorOptions = { audio: this.audio.sab };
      const node = new AudioWorkletNode(context, PROCESSOR_NAME, {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [2],
        processorOptions,
      });
      node.connect(context.destination);
      this.audioAttached = true;
      context.addEventListener("statechange", () => {
        if (context === this.context) void this.syncAudio();
      });
      await this.syncAudio();
    } catch (error) {
      console.error("cartridge: audio output failed, running without sound", error);
    }
  }

  private async syncAudio(): Promise<void> {
    await this.worker.setAudio(this.sampleRate);
  }
}
