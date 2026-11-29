// The emulator worker: owns the mGBA core and decides when frames run.
//
// Pacing: with audio on, the AudioWorklet's consumption is the clock. The worker
// keeps the audio ring about TARGET_LATENCY_S full and runs a frame whenever it
// drops below that, so emulation speed follows the audio hardware exactly (no
// drift, no crackle). With audio off it falls back to wall-clock pacing.
import * as Comlink from 'comlink'
import { loadCore, type Core } from './mgba'
import { AudioRing, Controls, FrameBuffer, type SharedBuffers } from './shared'
import { FRAMES_PER_SECOND, type RomInfo } from './types'

const TARGET_LATENCY_S = 0.06 // audio buffered ahead of the speakers
const FRAME_MS = 1000 / FRAMES_PER_SECOND
const MAX_FRAMES_PER_TICK = 4 // beyond this we drop time rather than fast-forward
const TICK_MS = 2

let core: Core | null = null
let frames: FrameBuffer
let audio: AudioRing
let controls: Controls

let loaded = false
let running = false
let sampleRate: number | null = null // null = no audio output: pace by wall clock
let lastTick = 0
let wallClockDebt = 0

function step(): void {
  const c = core!
  c.setButtons(controls.buttons)
  c.runFrame()
  const f = c.frame()
  frames.publish(f.pixels, f.stride, f.width, f.height)
  const { samples, frames: n } = c.pullAudio()
  if (sampleRate !== null) audio.write(samples, n)
}

function tick(): void {
  const now = performance.now()
  if (loaded && running) {
    let ran = 0
    if (sampleRate !== null) {
      const target = Math.min(audio.capacity / 2, sampleRate * TARGET_LATENCY_S)
      while (audio.available() < target && ran < MAX_FRAMES_PER_TICK) {
        step()
        ran++
      }
      wallClockDebt = 0
    } else {
      wallClockDebt += Math.min(now - lastTick, 250)
      while (wallClockDebt >= FRAME_MS && ran < MAX_FRAMES_PER_TICK) {
        step()
        wallClockDebt -= FRAME_MS
        ran++
      }
      if (ran === MAX_FRAMES_PER_TICK) wallClockDebt = 0
    }
  }
  lastTick = now
  setTimeout(tick, TICK_MS)
}

const api = {
  async init(buffers: SharedBuffers): Promise<{ version: string }> {
    core = await loadCore()
    frames = new FrameBuffer(buffers.frames)
    audio = new AudioRing(buffers.audio)
    controls = new Controls(buffers.controls)
    // Resample from the start so the core's audio buffer is always drained, even while
    // running silently. setAudio() switches to the real output rate.
    core.initAudio(48000)
    lastTick = performance.now()
    tick()
    return { version: core.version }
  },

  loadRom(bytes: Uint8Array): RomInfo | null {
    running = false
    const info = core!.loadRom(bytes)
    loaded = info !== null
    audio.clear()
    if (info) {
      // Show the first frame right away, even before power-on.
      core!.runFrame()
      const f = core!.frame()
      frames.publish(f.pixels, f.stride, f.width, f.height)
      core!.pullAudio()
    }
    return info
  },

  /** Starts or pauses emulation. */
  setRunning(on: boolean): void {
    running = on
    wallClockDebt = 0
    if (!on) audio.clear()
  },

  /** The AudioContext rate when audio is playing, or null to pace by wall clock. */
  setAudio(rate: number | null): void {
    if (rate !== null && rate !== sampleRate) core!.initAudio(rate)
    sampleRate = rate
    audio.clear()
    audio.resetStats()
  },

  reset(): void {
    core?.reset()
  },

  /**
   * Runs `count` frames of the loaded game as fast as possible (emulation + audio
   * resampling, no pacing) and reports the cost. Advances the game by that many frames.
   */
  benchmark(count: number): { msPerFrame: number; speed: number } | null {
    if (!loaded) return null
    const wasRunning = running
    running = false
    const c = core!
    c.setButtons(0)
    const start = performance.now()
    for (let i = 0; i < count; i++) {
      c.runFrame()
      c.pullAudio()
    }
    const msPerFrame = (performance.now() - start) / count
    const f = c.frame()
    frames.publish(f.pixels, f.stride, f.width, f.height)
    audio.clear()
    wallClockDebt = 0
    running = wasRunning
    return { msPerFrame, speed: FRAME_MS / msPerFrame }
  },
}

export type EmulatorWorkerApi = typeof api

Comlink.expose(api)
