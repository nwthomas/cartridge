import { Button, type ButtonMask } from '../core/types'

/** KeyboardEvent.code → button. Physical keys, so it works on any layout. */
export const KEY_MAP: Readonly<Record<string, number>> = {
  ArrowUp: Button.Up,
  ArrowDown: Button.Down,
  ArrowLeft: Button.Left,
  ArrowRight: Button.Right,
  KeyX: Button.A,
  KeyZ: Button.B,
  Enter: Button.Start,
  Backspace: Button.Select,
  ShiftRight: Button.Select,
  KeyA: Button.L,
  KeyS: Button.R,
}

/** Human-readable labels for the on-screen key legend. */
export const KEY_LEGEND: ReadonlyArray<[keys: string, button: string]> = [
  ['← ↑ → ↓', 'D-pad'],
  ['X', 'A'],
  ['Z', 'B'],
  ['Enter', 'Start'],
  ['Backspace / R-Shift', 'Select'],
  ['A', 'L'],
  ['S', 'R'],
]

/**
 * Tracks held keys and reports the combined button mask whenever it changes.
 * Returns a cleanup function.
 */
export function attachKeyboard(onChange: (mask: ButtonMask) => void): () => void {
  const held = new Map<string, number>()
  let mask = 0

  const update = () => {
    let next = 0
    for (const bit of held.values()) next |= bit
    if (next !== mask) {
      mask = next
      onChange(mask)
    }
  }

  const isTyping = (e: KeyboardEvent) =>
    e.target instanceof HTMLElement &&
    (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName))

  const onDown = (e: KeyboardEvent) => {
    const bit = KEY_MAP[e.code]
    if (bit === undefined || isTyping(e) || e.metaKey || e.ctrlKey) return
    e.preventDefault()
    held.set(e.code, bit)
    update()
  }
  const onUp = (e: KeyboardEvent) => {
    if (held.delete(e.code)) update()
  }
  const clear = () => {
    held.clear()
    update()
  }

  window.addEventListener('keydown', onDown)
  window.addEventListener('keyup', onUp)
  window.addEventListener('blur', clear)
  document.addEventListener('visibilitychange', clear)
  return () => {
    window.removeEventListener('keydown', onDown)
    window.removeEventListener('keyup', onUp)
    window.removeEventListener('blur', clear)
    document.removeEventListener('visibilitychange', clear)
  }
}
