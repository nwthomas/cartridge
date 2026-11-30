export const Platform = {
  GB: 0,
  GBA: 1,
} as const;

export type Platform = (typeof Platform)[keyof typeof Platform];

export type System = "gb" | "gbc" | "gba";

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
} as const;

export type ButtonMask = number;

export interface RomInfo {
  system: System;
  width: number;
  height: number;
}

export const FRAMES_PER_SECOND = 59.7275;
