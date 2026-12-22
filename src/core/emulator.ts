import * as Comlink from "comlink";
import { PROCESSOR_NAME, type ProcessorOptions } from "../audio/protocol";
import { AudioRing, Controls, FrameBuffer } from "./shared";
import type { ButtonMask, RomInfo } from "./types";
import type { EmulatorWorkerApi } from "./worker";

// Ring buffer capacity in frames. Large enough to absorb worker scheduling
// jitter, but small enough that queued audio stays within the latency budget.
const AUDIO_RING_FRAMES = 8192;
const TARGET_LATENCY_MS = 60;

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
  /** The context a gesture has started at least once. */
  private unlocked: AudioContext | null = null;
  private poweredOn = false;
  version = "";

  private constructor() {
    const worker = new Worker(new URL("./worker.ts", import.meta.url), {
      type: "module",
      name: "emulator",
    });
    this.thread = worker;
    this.worker = Comlink.wrap<EmulatorWorkerApi>(worker);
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

  dispose(): void {
    this.poweredOn = false;
    this.thread.terminate();
    this.releaseAudio();
  }

  /** Closes the audio output and drops the OS media session, so the phone's media
   * card goes away. The next gesture's unlockAudio() builds a fresh context. */
  releaseAudio(): void {
    void this.context?.close().catch(() => {});
    this.context = null;
    this.unlocked = null;
    this.attaching = null;
    this.audioAttached = false;
    setAudioSession("auto");
  }

  private get sampleRate(): number | null {
    return this.audioAttached && this.context?.state === "running" ? this.context.sampleRate : null;
  }

  async loadRom(bytes: Uint8Array, save: Uint8Array | null = null): Promise<RomInfo | null> {
    this.poweredOn = false;
    const transfers = save ? [bytes.buffer, save.buffer] : [bytes.buffer];
    return this.worker.loadRom(Comlink.transfer(bytes, transfers), save);
  }

  takeSave(): Promise<Uint8Array | null> {
    return this.worker.takeSave();
  }

  setButtons(mask: ButtonMask): void {
    this.controls.buttons = mask;
  }

  unlockAudio(): void {
    try {
      // iOS can close the context while the phone sleeps.
      if (this.context?.state === "closed") this.releaseAudio();
      const context = (this.context ??= new AudioContext({ latencyHint: "interactive" }));
      // A context only runs while a game does: the OS treats a running one as media
      // playing. The first gesture still starts it once, since iOS only lets a context
      // start inside a gesture; after that, powerOn() can resume it from anywhere.
      if (context.state !== "running" && (this.poweredOn || this.unlocked !== context)) {
        context
          .resume()
          .then(() => {
            this.unlocked = context;
            if (!this.poweredOn && context === this.context) return context.suspend();
          })
          .catch(() => {});
      }
      // iOS: play through the silent switch, like a game would.
      if (this.poweredOn) setAudioSession("playback");
      this.attaching ??= this.attachAudio(context);
    } catch (error) {
      console.error("cartridge: no AudioContext, running without sound", error);
    }
  }

  async powerOn(): Promise<void> {
    this.poweredOn = true;
    this.unlockAudio();
    await this.worker.setRunning(true);
    await this.syncAudio();
  }

  async powerOff(): Promise<void> {
    this.poweredOn = false;
    await this.worker.setRunning(false);
    if (!this.poweredOn) await this.silence();
  }

  async setPageVisible(visible: boolean): Promise<void> {
    if (!visible) {
      if (this.poweredOn) await this.worker.setRunning(false);
      await this.silence();
    } else if (this.poweredOn) {
      setAudioSession("playback");
      // Outside a gesture resume() can stay pending (iOS): run on the wall clock until
      // the statechange listener moves back to the audio clock.
      this.context?.resume().catch(() => {});
      await this.syncAudio();
      await this.worker.setRunning(true);
    }
  }

  /** Stops the audio output and drops the OS media session: the OS shows any running
   * context as media playing, even one outputting silence. */
  private async silence(): Promise<void> {
    setAudioSession("auto");
    await this.context?.suspend().catch(() => {});
  }

  loadedUrls(): Promise<string[]> {
    return this.worker.loadedUrls();
  }

  get audioInfo(): {
    state: AudioContextState;
    sampleRate: number;
    delayMs: number | null;
  } | null {
    const c = this.context;
    return c ? { state: c.state, sampleRate: c.sampleRate, delayMs: this.outputDelayMs(c) } : null;
  }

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

type AudioSessionType = "auto" | "playback";

/** iOS's audio session: "playback" plays through the silent switch and puts the page
 * in the OS media controls; "auto" takes it back out. */
function setAudioSession(type: AudioSessionType): void {
  const session = (globalThis.navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (session && session.type !== type) session.type = type;
}
