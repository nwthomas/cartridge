// Collects errors so they can be read on a phone, which has no console to look at.
// Installed once at startup (main.tsx); the Diagnostics panel subscribes.

export interface CapturedError {
  time: number
  message: string
}

const MAX = 20
let errors: readonly CapturedError[] = []
const listeners = new Set<() => void>()

function stringify(value: unknown): string {
  if (value instanceof Error) return `${value.name}: ${value.message}`
  if (typeof value === 'string') return value
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

export function recordError(...parts: unknown[]): void {
  errors = [...errors, { time: Date.now(), message: parts.map(stringify).join(' ') }].slice(-MAX)
  for (const listener of listeners) listener()
}

export function getErrors(): readonly CapturedError[] {
  return errors
}

export function subscribeErrors(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

let installed = false

/** Captures uncaught errors, unhandled rejections and console.error calls. */
export function installErrorCapture(): void {
  if (installed) return
  installed = true
  window.addEventListener('error', (e) => recordError(e.error ?? e.message))
  window.addEventListener('unhandledrejection', (e) => recordError('Unhandled rejection:', e.reason))
  const original = console.error.bind(console)
  console.error = (...args: unknown[]) => {
    recordError(...args)
    original(...args)
  }
}
