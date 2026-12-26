import createMgba, { type MainModule } from "./wasm/mgba.js";
import { Platform, type ButtonMask, type RomInfo, type System } from "./types";

export interface Frame {
  pixels: Uint32Array;
  stride: number;
  width: number;
  height: number;
}

export interface Core {
  readonly version: string;
  loadRom(bytes: Uint8Array, save?: Uint8Array | null): RomInfo | null;
  cloneSave(): Uint8Array | null;
  /** FNV-style hash of the current save state, computed in wasm memory. 0 when there is no save. */
  hashSave(): number;
  runFrame(): void;
  setButtons(mask: ButtonMask): void;
  frame(): Frame;
  initAudio(sampleRate: number): void;
  pullAudio(): { samples: Float32Array; frames: number };
}

export async function loadCore(): Promise<Core> {
  const m: MainModule = await createMgba();

  const str = (ptr: number) => m.UTF8ToString(ptr);
  const version = `${str(m._gk_version())} (${str(m._gk_git_commit())})`;

  return {
    version,

    loadRom(bytes, save) {
      const ptr = m._malloc(bytes.byteLength);
      const savePtr = save?.byteLength ? m._malloc(save.byteLength) : 0;
      try {
        m.HEAPU8.set(bytes, ptr);
        if (save && savePtr) m.HEAPU8.set(save, savePtr);
        const platform = m._gk_load_rom(ptr, bytes.byteLength, savePtr, savePtr ? save!.byteLength : 0);
        if (platform < 0) return null;
        const system: System = platform === Platform.GBA ? "gba" : m._gk_is_cgb() ? "gbc" : "gb";
        return {
          system,
          width: m._gk_width(),
          height: m._gk_height(),
        };
      } finally {
        m._free(ptr);
        if (savePtr) m._free(savePtr);
      }
    },

    cloneSave() {
      const size = m._gk_save_clone();
      if (!size) return null;
      return m.HEAPU8.slice(m._gk_save_data(), m._gk_save_data() + size);
    },

    hashSave() {
      // Hash in place in the wasm heap: the worker polls this constantly, and
      // copying the save into JS just to find out it hasn't changed is wasteful.
      const size = m._gk_save_clone();
      if (!size) return 0;
      const heap = m.HEAPU8;
      const view = new DataView(heap.buffer, heap.byteOffset + m._gk_save_data(), size);
      let h = 0x811c9dc5;
      const whole = size >> 2;
      for (let i = 0; i < whole; i++) h = Math.imul(h ^ view.getUint32(i * 4), 0x01000193);
      for (let i = whole << 2; i < size; i++) h = Math.imul(h ^ view.getUint8(i), 0x01000193);
      return Math.imul(h ^ size, 0x85ebca6b) >>> 0 || 1;
    },

    runFrame: () => m._gk_run_frame(),
    setButtons: (mask) => m._gk_set_keys(mask),

    frame() {
      const stride = m._gk_stride();
      const height = m._gk_height();
      // Re-read the heap each time: memory growth replaces the buffer.
      const pixels = new Uint32Array(m.HEAPU8.buffer, m._gk_frame_buffer(), stride * height);
      return { pixels, stride, width: m._gk_width(), height };
    },

    initAudio: (sampleRate) => m._gk_audio_init(sampleRate),

    pullAudio() {
      const frames = m._gk_audio_pull();
      const samples = new Float32Array(m.HEAPU8.buffer, m._gk_audio_samples(), frames * 2);
      return { samples, frames };
    },
  };
}
