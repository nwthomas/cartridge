import createMgba, { type MainModule } from "./wasm/mgba.js";
import { Platform, type ButtonMask, type RomInfo, type System } from "./types";

export interface Frame {
  /** One 32-bit pixel per entry, bytes R, G, B, X (alpha byte is undefined). */
  pixels: Uint32Array;
  stride: number;
  width: number;
  height: number;
}

export interface Core {
  readonly version: string;
  /** Loads a ROM and its stored cartridge save, if any (both copied). Null if not a ROM. */
  loadRom(bytes: Uint8Array, save?: Uint8Array | null): RomInfo | null;
  /** A copy of the cartridge save memory, or null if the game has none (yet). */
  cloneSave(): Uint8Array | null;
  runFrame(): void;
  setButtons(mask: ButtonMask): void;
  reset(): void;
  /** The current frame. A view into WASM memory: valid until the next runFrame. */
  frame(): Frame;
  initAudio(sampleRate: number): void;
  /** Interleaved stereo, valid until the next call. Call after every runFrame, even if discarded. */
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
          title: str(m._gk_title()).trim(),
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

    runFrame: () => m._gk_run_frame(),
    setButtons: (mask) => m._gk_set_keys(mask),
    reset: () => m._gk_reset(),

    frame() {
      const stride = m._gk_stride();
      const height = m._gk_height();
      // Re-read the heap views each time: memory growth replaces the underlying buffer.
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
