import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import { loadCore } from './core/mgba.ts'
import './styles/global.css'

// Start fetching and compiling the WASM core before React renders anything.
const corePromise = loadCore()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App corePromise={corePromise} />
  </StrictMode>,
)
