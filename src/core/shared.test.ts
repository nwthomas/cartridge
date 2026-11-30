import { AudioRing, Controls, FrameBuffer } from "./shared";
import { describe, expect, test } from "bun:test";

function frames(count: number, from = 0): Float32Array {
  const out = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    out[i * 2] = from + i;
    out[i * 2 + 1] = -(from + i);
  }
  return out;
}

describe("AudioRing", () => {
  test("rejects capacities that are not a power of two", () => {
    expect(() => AudioRing.create(1000)).toThrow(RangeError);
    expect(() => AudioRing.create(0)).toThrow(RangeError);
  });

  test("reads back what was written, as planar L/R", () => {
    const ring = AudioRing.create(16);
    expect(ring.write(frames(5), 5)).toBe(5);
    expect(ring.available()).toBe(5);

    const l = new Float32Array(5);
    const r = new Float32Array(5);
    expect(ring.read(l, r)).toBe(5);
    expect([...l]).toEqual([0, 1, 2, 3, 4]);
    expect([...r]).toEqual([-0, -1, -2, -3, -4]);
    expect(ring.available()).toBe(0);
  });

  test("wraps around the end of the buffer", () => {
    const ring = AudioRing.create(8);
    const l = new Float32Array(6);
    const r = new Float32Array(6);
    ring.write(frames(6), 6);
    ring.read(l, r);
    ring.write(frames(6, 100), 6);
    expect(ring.read(l, r)).toBe(6);
    expect([...l]).toEqual([100, 101, 102, 103, 104, 105]);
  });

  test("drops frames that do not fit", () => {
    const ring = AudioRing.create(8);
    expect(ring.write(frames(10), 10)).toBe(8);
    expect(ring.write(frames(1), 1)).toBe(0);
    expect(ring.available()).toBe(8);
  });

  test("pads with silence and counts an underrun when starved", () => {
    const ring = AudioRing.create(8);
    ring.write(frames(2, 7), 2);
    const l = new Float32Array(4).fill(9);
    const r = new Float32Array(4).fill(9);
    expect(ring.read(l, r)).toBe(2);
    expect([...l]).toEqual([7, 8, 0, 0]);
    expect(ring.underruns).toBe(1);
    ring.resetStats();
    expect(ring.underruns).toBe(0);
  });

  test("an idle ring that was never written does not count underruns", () => {
    const ring = AudioRing.create(8);
    ring.read(new Float32Array(4), new Float32Array(4));
    expect(ring.underruns).toBe(0);
  });

  test("counts a stall once, and silence after a clear (paused) not at all", () => {
    const ring = AudioRing.create(8);
    ring.write(frames(2), 2);
    for (let i = 0; i < 3; i++) ring.read(new Float32Array(4), new Float32Array(4));
    expect(ring.underruns).toBe(1);
    ring.write(frames(3), 3);
    ring.clear();
    for (let i = 0; i < 3; i++) ring.read(new Float32Array(4), new Float32Array(4));
    expect(ring.underruns).toBe(1);
  });

  test("clear drops buffered audio, applied by the reader", () => {
    const ring = AudioRing.create(8);
    ring.write(frames(5), 5);
    ring.clear();
    expect(ring.available()).toBe(0);
    ring.write(frames(2, 40), 2);
    expect(ring.available()).toBe(2);
    const l = new Float32Array(4);
    expect(ring.read(l, new Float32Array(4))).toBe(2);
    expect([...l]).toEqual([40, 41, 0, 0]);
  });

  test("the reader skips ahead when too much is queued", () => {
    const ring = AudioRing.create(16);
    ring.setMaxLatency(8);
    ring.write(frames(12), 12);
    const l = new Float32Array(2);
    ring.read(l, new Float32Array(2));
    expect([...l]).toEqual([8, 9]);
    expect(ring.available()).toBe(2);
  });

  test("keeps working when the 32-bit counters wrap", () => {
    const ring = AudioRing.create(8);
    const header = new Int32Array(ring.sab, 0, 2);
    header[0] = -3;
    header[1] = -3;
    ring.write(frames(6, 50), 6);
    expect(ring.available()).toBe(6);
    const l = new Float32Array(6);
    expect(ring.read(l, new Float32Array(6))).toBe(6);
    expect([...l]).toEqual([50, 51, 52, 53, 54, 55]);
  });

  test("a second view on the same buffer sees the same data", () => {
    const writer = AudioRing.create(8);
    const reader = new AudioRing(writer.sab);
    writer.write(frames(3), 3);
    expect(reader.available()).toBe(3);
    expect(reader.capacity).toBe(8);
  });
});

describe("FrameBuffer", () => {
  test("returns null until something is published", () => {
    expect(FrameBuffer.create().latest(0)).toBeNull();
  });

  test("publishes packed, opaque rows from a strided source", () => {
    const fb = FrameBuffer.create();
    const stride = 4;
    const src = new Uint32Array(stride * 2);
    src.set([0x010203, 0x040506, 0xdead, 0xdead], 0);
    src.set([0x070809, 0x0a0b0c, 0xdead, 0xdead], 4);
    fb.publish(src, stride, 2, 2);

    const frame = new FrameBuffer(fb.sab).latest(0)!;
    expect(frame.seq).toBe(1);
    expect([frame.width, frame.height]).toEqual([2, 2]);
    expect([...frame.pixels].map((p) => (p >>> 0).toString(16))).toEqual([
      "ff010203",
      "ff040506",
      "ff070809",
      "ff0a0b0c",
    ]);
    expect(fb.latest(1)).toBeNull();
  });

  test("alternates slots so the newest frame is never the one being written", () => {
    const fb = FrameBuffer.create();
    fb.publish(new Uint32Array([1]), 1, 1, 1);
    const first = fb.latest(0)!;
    fb.publish(new Uint32Array([2]), 1, 1, 1);
    const second = fb.latest(first.seq)!;
    expect(first.pixels[0] & 0xffffff).toBe(1);
    expect(second.pixels[0] & 0xffffff).toBe(2);
    expect(second.pixels.byteOffset).not.toBe(first.pixels.byteOffset);
  });
});

describe("Controls", () => {
  test("shares the button mask across views", () => {
    const a = Controls.create();
    const b = new Controls(a.sab);
    a.buttons = 0b1010;
    expect(b.buttons).toBe(0b1010);
  });
});
