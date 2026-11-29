import * as Comlink from "comlink";
import workletUrl from "../audio/worklet.ts?worker&url";
import { PROCESSOR_NAME, type ProcessorOptions } from "../audio/protocol";
import { AudioRing, Controls, FrameBuffer } from "./shared";
import type { ButtonMask, RomInfo } from "./types";
import type { EmulatorWorkerApi } from "./worker";

/** ~170 ms at 48 kHz: room for the target latency plus a few frames of slack. */
const AUDIO_RING_FRAMES = 8192;

export class Emulator {
  readonly frames = FrameBuffer.create();
  readonly audio = AudioRing.create(AUDIO_RING_FRAMES);
  private readonly controls = Controls.create();
  private readonly worker: Comlink.Remote<EmulatorWorkerApi>;
  private readonly workerFailed: Promise<never>;
  private context: AudioContext | null = null;
  private audioAttached = false;
  private poweredOn = false;
  version = "";

  private constructor() {
    const worker = new Worker(new URL("./worker.ts", import.meta.url), {
      type: "module",
      name: "emulator",
    });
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
    const { version } = await Promise.race([init, emulator.workerFailed]);
    emulator.version = version;
    return emulator;
  }

  get isOn(): boolean {
    return this.poweredOn;
  }

  get sampleRate(): number | null {
    // Only with the worklet consuming: otherwise the ring would fill and stall the game.
    return this.audioAttached && this.context?.state === "running" ? this.context.sampleRate : null;
  }

  /** The bytes are transferred to the worker. */
  async loadRom(bytes: Uint8Array): Promise<RomInfo | null> {
    this.poweredOn = false;
    await this.context?.suspend();
    return this.worker.loadRom(Comlink.transfer(bytes, [bytes.buffer]));
  }

  setButtons(mask: ButtonMask): void {
    this.controls.buttons = mask;
  }

  /** Call from a user gesture: iOS only lets audio start inside one. */
  async powerOn(): Promise<void> {
    // Audio first, synchronously, while the gesture is still active. Never awaited:
    // a blocked or slow resume() must not stop the game from running.
    let context: AudioContext | null = null;
    try {
      context = this.context ??= new AudioContext({
        latencyHint: "interactive",
      });
      context.resume().catch(() => {});
      // iOS: play through the ring/silent switch, like a game would.
      const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
      if (session) session.type = "playback";
    } catch (error) {
      console.error("gamekid: no AudioContext, running without sound", error);
    }

    // Run now, paced by the wall clock; the worker switches to the audio clock
    // once sound is actually playing.
    this.poweredOn = true;
    await this.worker.setRunning(true);

    if (context && !this.audioAttached) {
      try {
        await context.audioWorklet.addModule(workletUrl);
        const processorOptions: ProcessorOptions = { audio: this.audio.sab };
        const node = new AudioWorkletNode(context, PROCESSOR_NAME, {
          numberOfInputs: 0,
          numberOfOutputs: 1,
          outputChannelCount: [2],
          processorOptions,
        });
        node.connect(context.destination);
        this.audioAttached = true;
        context.addEventListener("statechange", () => void this.syncAudio());
      } catch (error) {
        console.error("gamekid: audio output failed, running without sound", error);
      }
    }
    await this.syncAudio();
  }

  async powerOff(): Promise<void> {
    this.poweredOn = false;
    await this.worker.setRunning(false);
    await this.context?.suspend();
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

  async reset(): Promise<void> {
    await this.worker.reset();
  }

  benchmark(frames = 600): Promise<{ msPerFrame: number; speed: number } | null> {
    return this.worker.benchmark(frames);
  }

  get audioInfo(): {
    state: AudioContextState;
    sampleRate: number;
    baseLatency: number;
  } | null {
    const c = this.context;
    return c ? { state: c.state, sampleRate: c.sampleRate, baseLatency: c.baseLatency } : null;
  }

  private async syncAudio(): Promise<void> {
    await this.worker.setAudio(this.sampleRate);
  }
}
