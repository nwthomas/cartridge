import { AudioRing } from "../core/shared";
import { PROCESSOR_NAME, type ProcessorOptions } from "./protocol";

declare abstract class AudioWorkletProcessor {
  constructor(options?: { processorOptions?: unknown });
  abstract process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean;
}
declare function registerProcessor(name: string, ctor: new (options: never) => AudioWorkletProcessor): void;

class RingPlayer extends AudioWorkletProcessor {
  private readonly ring: AudioRing;

  constructor(options: { processorOptions: ProcessorOptions }) {
    super();
    this.ring = new AudioRing(options.processorOptions.audio);
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const [left, right] = outputs[0];
    this.ring.read(left, right ?? left);
    return true;
  }
}

registerProcessor(PROCESSOR_NAME, RingPlayer);
