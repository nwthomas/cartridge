// Values returned by gk_load_rom (see native/glue.c).
export const Platform = {
  GB: 0, // DMG or GBC
  GBA: 1,
} as const
export type Platform = (typeof Platform)[keyof typeof Platform]

/** The hardware being emulated: picks the shell, shader and button layout. */
export type System = 'gb' | 'gbc' | 'gba'

// Button bit positions passed to setButtons (same for GB and GBA; GB ignores L/R).
export const Button = {
  A: 1 << 0,
  B: 1 << 1,
  Select: 1 << 2,
  Start: 1 << 3,
  Right: 1 << 4,
  Left: 1 << 5,
  Up: 1 << 6,
  Down: 1 << 7,
  R: 1 << 8,
  L: 1 << 9,
} as const
export type ButtonName = keyof typeof Button
export type ButtonMask = number

export interface RomInfo {
  system: System
  title: string
  width: number
  height: number
}

/** Both GB (4194304 Hz / 70224) and GBA (16777216 Hz / 280896) run at this rate. */
export const FRAMES_PER_SECOND = 59.7275
