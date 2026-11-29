// Shared-memory structures between the main thread, the emulator worker and the
// AudioWorklet. Each wraps a SharedArrayBuffer so it can be rebuilt on the other side
// from the buffer alone (`new FrameBuffer(sab)`).
//
// Everything here is single-producer / single-consumer and lock-free.

/** Largest frame any system produces (GB with SGB borders is 256×224). */
export const MAX_FRAME_PIXELS = 256 * 224

// ---------------------------------------------------------------------------
// Frames: worker → main thread
// ---------------------------------------------------------------------------

const F_SEQ = 0 // increments on every publish
const F_SLOT = 1 // slot holding the newest frame
const F_WIDTH = 2
const F_HEIGHT = 3
const F_HEADER = 4
const SLOTS = 2

export interface FrameView {
  seq: number
  width: number
  height: number
  /** Packed rows (stride = width), opaque RGBA bytes. A view into shared memory. */
  pixels: Uint32Array
}

/**
 * Double-buffered frame store. The worker writes into the slot the reader isn't on,
 * then publishes it with one atomic store. A reader copying a frame (microseconds)
 * can only be overwritten if the worker publishes two whole frames meanwhile, which
 * takes several milliseconds.
 */
export class FrameBuffer {
  readonly sab: SharedArrayBuffer
  private readonly header: Int32Array
  private readonly slots: Uint32Array[]

  static create(): FrameBuffer {
    return new FrameBuffer(new SharedArrayBuffer(F_HEADER * 4 + SLOTS * MAX_FRAME_PIXELS * 4))
  }

  constructor(sab: SharedArrayBuffer) {
    this.sab = sab
    this.header = new Int32Array(sab, 0, F_HEADER)
    this.slots = Array.from(
      { length: SLOTS },
      (_, i) => new Uint32Array(sab, F_HEADER * 4 + i * MAX_FRAME_PIXELS * 4, MAX_FRAME_PIXELS),
    )
  }

  /** Copies a frame in (forcing alpha opaque) and makes it the newest. Worker side. */
  publish(src: Uint32Array, stride: number, width: number, height: number): void {
    const slot = (Atomics.load(this.header, F_SLOT) + 1) % SLOTS
    const dst = this.slots[slot]
    for (let y = 0; y < height; y++) {
      const s = y * stride
      const d = y * width
      for (let x = 0; x < width; x++) dst[d + x] = src[s + x] | 0xff000000
    }
    this.header[F_WIDTH] = width
    this.header[F_HEIGHT] = height
    Atomics.store(this.header, F_SLOT, slot)
    Atomics.add(this.header, F_SEQ, 1)
  }

  /** The newest frame, or null if nothing new since `lastSeq`. Reader side. */
  latest(lastSeq: number): FrameView | null {
    const seq = Atomics.load(this.header, F_SEQ)
    if (seq === lastSeq) return null
    const slot = Atomics.load(this.header, F_SLOT)
    const width = this.header[F_WIDTH]
    const height = this.header[F_HEIGHT]
    return { seq, width, height, pixels: this.slots[slot].subarray(0, width * height) }
  }
}

// ---------------------------------------------------------------------------
// Audio: worker → AudioWorklet
// ---------------------------------------------------------------------------

const A_READ = 0 // total frames read (wraps at 2^32)
const A_WRITE = 1 // total frames written
const A_UNDERRUNS = 2 // render quanta the worklet had to pad with silence
const A_HEADER = 4

/** Stereo float ring buffer. Indices count frames and only ever increase (mod 2^32). */
export class AudioRing {
  readonly sab: SharedArrayBuffer
  readonly capacity: number
  private readonly header: Int32Array
  private readonly data: Float32Array

  /** `capacityFrames` must be a power of two, so positions stay continuous when the counters wrap. */
  static create(capacityFrames: number): AudioRing {
    if (capacityFrames <= 0 || (capacityFrames & (capacityFrames - 1)) !== 0) {
      throw new RangeError(`AudioRing capacity must be a power of two, got ${capacityFrames}`)
    }
    return new AudioRing(new SharedArrayBuffer(A_HEADER * 4 + capacityFrames * 2 * 4))
  }

  constructor(sab: SharedArrayBuffer) {
    this.sab = sab
    this.header = new Int32Array(sab, 0, A_HEADER)
    this.data = new Float32Array(sab, A_HEADER * 4)
    this.capacity = this.data.length / 2
  }

  /** Frames waiting to be played. */
  available(): number {
    return (Atomics.load(this.header, A_WRITE) - Atomics.load(this.header, A_READ)) >>> 0
  }

  get underruns(): number {
    return Atomics.load(this.header, A_UNDERRUNS)
  }

  /** Appends interleaved stereo frames; drops what doesn't fit. Returns frames written. Worker side. */
  write(interleaved: Float32Array, frames: number): number {
    const write = Atomics.load(this.header, A_WRITE)
    const free = this.capacity - this.available()
    const n = Math.min(frames, free)
    const start = (write >>> 0) % this.capacity
    const first = Math.min(n, this.capacity - start)
    this.data.set(interleaved.subarray(0, first * 2), start * 2)
    if (n > first) this.data.set(interleaved.subarray(first * 2, n * 2), 0)
    Atomics.store(this.header, A_WRITE, (write + n) | 0)
    return n
  }

  /** Fills planar L/R outputs; pads with silence on underrun. Returns frames read. Worklet side. */
  read(left: Float32Array, right: Float32Array): number {
    const read = Atomics.load(this.header, A_READ)
    const n = Math.min(left.length, this.available())
    let pos = (read >>> 0) % this.capacity
    for (let i = 0; i < n; i++) {
      left[i] = this.data[pos * 2]
      right[i] = this.data[pos * 2 + 1]
      if (++pos === this.capacity) pos = 0
    }
    if (n < left.length) {
      left.fill(0, n)
      right.fill(0, n)
      // Only count real starvation, not an idle ring (paused / not started).
      if (n > 0 || Atomics.load(this.header, A_WRITE) !== 0) Atomics.add(this.header, A_UNDERRUNS, 1)
    }
    Atomics.store(this.header, A_READ, (read + n) | 0)
    return n
  }

  /** Drops everything buffered (e.g. on pause or ROM change). Call from the writer side. */
  clear(): void {
    Atomics.store(this.header, A_READ, Atomics.load(this.header, A_WRITE))
  }

  /** Forgets underruns counted so far (e.g. when playback starts or resumes). */
  resetStats(): void {
    Atomics.store(this.header, A_UNDERRUNS, 0)
  }
}

// ---------------------------------------------------------------------------
// Controls: main thread → worker
// ---------------------------------------------------------------------------

const C_BUTTONS = 0

/** Input state the worker reads before every frame, with no message round trip. */
export class Controls {
  readonly sab: SharedArrayBuffer
  private readonly words: Int32Array

  static create(): Controls {
    return new Controls(new SharedArrayBuffer(4 * 4))
  }

  constructor(sab: SharedArrayBuffer) {
    this.sab = sab
    this.words = new Int32Array(sab)
  }

  get buttons(): number {
    return Atomics.load(this.words, C_BUTTONS)
  }

  set buttons(mask: number) {
    Atomics.store(this.words, C_BUTTONS, mask)
  }
}

/** The three buffers, as sent to the worker in one message. */
export interface SharedBuffers {
  frames: SharedArrayBuffer
  audio: SharedArrayBuffer
  controls: SharedArrayBuffer
}
