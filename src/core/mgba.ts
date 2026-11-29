// Typed wrapper around the mGBA WASM module built by scripts/build-core.sh.
// This is the only file that knows about mGBA; the rest of the app uses `Core`.
import createMgba, { type MainModule } from './wasm/mgba.js'
import type { ButtonMask, Platform, RomInfo } from './types'

export interface Core {
  readonly version: string
  /** Loads a ROM (bytes are copied). Returns null if mGBA can't identify it. */
  loadRom(bytes: Uint8Array): RomInfo | null
  runFrame(): void
  setButtons(mask: ButtonMask): void
  reset(): void
  /** RGBX pixels for the current frame. Valid until the next runFrame; row stride = `stride` pixels. */
  frame(): { pixels: Uint8Array; stride: number; width: number; height: number }
}

export async function loadCore(): Promise<Core> {
  const m: MainModule = await createMgba()

  const version = `${m.UTF8ToString(m._gk_version())} (${m.UTF8ToString(m._gk_git_commit())})`

  return {
    version,

    loadRom(bytes) {
      const ptr = m._malloc(bytes.byteLength)
      try {
        m.HEAPU8.set(bytes, ptr)
        const platform = m._gk_load_rom(ptr, bytes.byteLength)
        if (platform < 0) return null
        return { platform: platform as Platform, width: m._gk_width(), height: m._gk_height() }
      } finally {
        m._free(ptr)
      }
    },

    runFrame: () => m._gk_run_frame(),
    setButtons: (mask) => m._gk_set_keys(mask),
    reset: () => m._gk_reset(),

    frame() {
      const stride = m._gk_stride()
      const width = m._gk_width()
      const height = m._gk_height()
      // Re-read HEAPU8 each time: memory growth replaces the underlying buffer.
      const pixels = m.HEAPU8.subarray(m._gk_frame_buffer(), m._gk_frame_buffer() + stride * height * 4)
      return { pixels, stride, width, height }
    },
  }
}
