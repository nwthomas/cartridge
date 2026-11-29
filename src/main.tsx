import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import { Emulator } from './core/emulator.ts'
import { installErrorCapture } from './diagnostics/errors.ts'
import './styles/global.css'

// Keep errors readable on phones (Diagnostics panel), which have no console.
installErrorCapture()

// Start the worker (which fetches and compiles the WASM core) before React renders.
const emulatorPromise = Emulator.create()

// Dev only: inspect the running emulator from the console (`await __gamekid`).
if (import.meta.env.DEV) Object.assign(globalThis, { __gamekid: emulatorPromise })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App emulatorPromise={emulatorPromise} />
  </StrictMode>,
)
