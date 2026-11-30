export const MAX_FRAME_PIXELS = 256 * 224;

const F_SEQ = 0;
const F_SLOT = 1;
const F_WIDTH = 2;
const F_HEIGHT = 3;
const F_HEADER = 4;
const SLOTS = 2;

export interface FrameView {
  seq: number;
  width: number;
  height: number;
  pixels: Uint32Array;
}

// A reader copying a frame (microseconds) is only overwritten if the worker publishes
// two whole frames meanwhile (several milliseconds).
export class FrameBuffer {
  readonly sab: SharedArrayBuffer;
  private readonly header: Int32Array;
  private readonly slots: Uint32Array[];

  static create(): FrameBuffer {
    return new FrameBuffer(new SharedArrayBuffer(F_HEADER * 4 + SLOTS * MAX_FRAME_PIXELS * 4));
  }

  constructor(sab: SharedArrayBuffer) {
    this.sab = sab;
    this.header = new Int32Array(sab, 0, F_HEADER);
    this.slots = Array.from(
      { length: SLOTS },
      (_, i) => new Uint32Array(sab, F_HEADER * 4 + i * MAX_FRAME_PIXELS * 4, MAX_FRAME_PIXELS),
    );
  }

  publish(src: Uint32Array, stride: number, width: number, height: number): void {
    const slot = (Atomics.load(this.header, F_SLOT) + 1) % SLOTS;
    const dst = this.slots[slot];
    for (let y = 0; y < height; y++) {
      const s = y * stride;
      const d = y * width;
      for (let x = 0; x < width; x++) dst[d + x] = src[s + x] | 0xff000000;
    }
    this.header[F_WIDTH] = width;
    this.header[F_HEIGHT] = height;
    Atomics.store(this.header, F_SLOT, slot);
    Atomics.add(this.header, F_SEQ, 1);
  }

  latest(lastSeq: number): FrameView | null {
    const seq = Atomics.load(this.header, F_SEQ);
    if (seq === lastSeq) return null;
    const slot = Atomics.load(this.header, F_SLOT);
    const width = this.header[F_WIDTH];
    const height = this.header[F_HEIGHT];
    return {
      seq,
      width,
      height,
      pixels: this.slots[slot].subarray(0, width * height),
    };
  }
}

const A_READ = 0;
const A_WRITE = 1;
const A_UNDERRUNS = 2;
const A_CLEAR_PENDING = 3;
const A_CLEAR_AT = 4;
const A_MAX_LATENCY = 5;
const A_HEADER = 8;

/**
 * Single-producer (emulator worker), single-consumer (audio worklet) ring of stereo
 * frames. Only the reader moves the read position, so a clear is a request that the
 * reader carries out on its next read; it also caps how far behind it can fall.
 */
export class AudioRing {
  readonly sab: SharedArrayBuffer;
  readonly capacity: number;
  private readonly header: Int32Array;
  private readonly data: Float32Array;

  /** `capacityFrames` must be a power of two, so positions stay continuous when the counters wrap. */
  static create(capacityFrames: number): AudioRing {
    if (capacityFrames <= 0 || (capacityFrames & (capacityFrames - 1)) !== 0) {
      throw new RangeError(`AudioRing capacity must be a power of two, got ${capacityFrames}`);
    }
    return new AudioRing(new SharedArrayBuffer(A_HEADER * 4 + capacityFrames * 2 * 4));
  }

  constructor(sab: SharedArrayBuffer) {
    this.sab = sab;
    this.header = new Int32Array(sab, 0, A_HEADER);
    this.data = new Float32Array(sab, A_HEADER * 4);
    this.capacity = this.data.length / 2;
  }

  /** Frames waiting to be played (as the writer sees it, counting a pending clear). */
  available(): number {
    const from = Atomics.load(this.header, A_CLEAR_PENDING)
      ? Atomics.load(this.header, A_CLEAR_AT)
      : Atomics.load(this.header, A_READ);
    return (Atomics.load(this.header, A_WRITE) - from) >>> 0;
  }

  /** Total frames the reader has consumed; it moves only while audio is actually playing. */
  readPosition(): number {
    return Atomics.load(this.header, A_READ);
  }

  get underruns(): number {
    return Atomics.load(this.header, A_UNDERRUNS);
  }

  /** The most the reader lets queue up before skipping ahead (0 = no limit). */
  setMaxLatency(frames: number): void {
    Atomics.store(this.header, A_MAX_LATENCY, Math.min(frames, this.capacity) | 0);
  }

  write(interleaved: Float32Array, frames: number): number {
    const write = Atomics.load(this.header, A_WRITE);
    const free = this.capacity - this.available();
    const n = Math.min(frames, free);
    const start = (write >>> 0) % this.capacity;
    const first = Math.min(n, this.capacity - start);
    this.data.set(interleaved.subarray(0, first * 2), start * 2);
    if (n > first) this.data.set(interleaved.subarray(first * 2, n * 2), 0);
    Atomics.store(this.header, A_WRITE, (write + n) | 0);
    return n;
  }

  read(left: Float32Array, right: Float32Array): number {
    let read = Atomics.load(this.header, A_READ);
    const write = Atomics.load(this.header, A_WRITE);
    if (Atomics.exchange(this.header, A_CLEAR_PENDING, 0)) read = Atomics.load(this.header, A_CLEAR_AT);
    // Fallen too far behind (e.g. the output stalled): skip to half the limit so sound
    // stays in step with the picture.
    const max = Atomics.load(this.header, A_MAX_LATENCY);
    if (max > 0 && (write - read) >>> 0 > max) read = (write - (max >>> 1)) | 0;

    const n = Math.min(left.length, (write - read) >>> 0);
    let pos = (read >>> 0) % this.capacity;
    for (let i = 0; i < n; i++) {
      left[i] = this.data[pos * 2];
      right[i] = this.data[pos * 2 + 1];
      if (++pos === this.capacity) pos = 0;
    }
    if (n < left.length) {
      left.fill(0, n);
      right.fill(0, n);
      // Only count real starvation, not an idle ring (paused / not started).
      if (n > 0 || write !== 0) Atomics.add(this.header, A_UNDERRUNS, 1);
    }
    Atomics.store(this.header, A_READ, (read + n) | 0);
    return n;
  }

  /** Drops everything written so far (applied by the reader on its next read). */
  clear(): void {
    Atomics.store(this.header, A_CLEAR_AT, Atomics.load(this.header, A_WRITE));
    Atomics.store(this.header, A_CLEAR_PENDING, 1);
  }

  resetStats(): void {
    Atomics.store(this.header, A_UNDERRUNS, 0);
  }
}

const C_BUTTONS = 0;

export class Controls {
  readonly sab: SharedArrayBuffer;
  private readonly words: Int32Array;

  static create(): Controls {
    return new Controls(new SharedArrayBuffer(4 * 4));
  }

  constructor(sab: SharedArrayBuffer) {
    this.sab = sab;
    this.words = new Int32Array(sab);
  }

  get buttons(): number {
    return Atomics.load(this.words, C_BUTTONS);
  }

  set buttons(mask: number) {
    Atomics.store(this.words, C_BUTTONS, mask);
  }
}

export interface SharedBuffers {
  frames: SharedArrayBuffer;
  audio: SharedArrayBuffer;
  controls: SharedArrayBuffer;
}
