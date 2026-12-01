import { AudioRing } from "../core/shared";
import { PROCESSOR_NAME, type ProcessorOptions } from "./protocol";

declare abstract class AudioWorkletProcessor {
  constructor(options?: { processorOptions?: unknown });
  abstract process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean;
}
declare function registerProcessor(name: string, ctor: new (options: never) => AudioWorkletProcessor): void;

/** Samples to ramp the volume back up over after the ring ran dry (~2.7ms at 48kHz). */
const FADE_IN_SAMPLES = 128;
/** Per-sample decay of the last sample when the ring runs dry (~2ms time constant at 48kHz). */
const TAIL_DECAY = 0.99;

class RingPlayer extends AudioWorkletProcessor {
  private readonly ring: AudioRing;
  /** Fade-in gain; 0 after a dropout, so audio resumes without a step. */
  private gain = 0;
  private tailL = 0;
  private tailR = 0;

  constructor(options: { processorOptions: ProcessorOptions }) {
    super();
    this.ring = new AudioRing(options.processorOptions.audio);
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const [left, maybeRight] = outputs[0];
    const right = maybeRight ?? left;
    const stereo = right !== left;
    const n = this.ring.read(left, right);

    // A jump between the signal and silence is heard as a pop: ramp into the signal after
    // a dropout and let the last sample decay out instead of cutting to zero.
    for (let i = 0; i < n && this.gain < 1; i++) {
      this.gain = Math.min(1, this.gain + 1 / FADE_IN_SAMPLES);
      left[i] *= this.gain;
      if (stereo) right[i] *= this.gain;
    }
    if (n > 0) {
      this.tailL = left[n - 1];
      this.tailR = right[n - 1];
    }
    if (n < left.length) {
      for (let i = n; i < left.length; i++) {
        this.tailL *= TAIL_DECAY;
        this.tailR *= TAIL_DECAY;
        left[i] = this.tailL;
        if (stereo) right[i] = this.tailR;
      }
      this.gain = 0;
    }
    return true;
  }
}

registerProcessor(PROCESSOR_NAME, RingPlayer);
