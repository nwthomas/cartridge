import "./styles/global.css";

import App from "./App.tsx";
import { Emulator } from "./core/emulator.ts";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { installErrorCapture } from "./diagnostics/errors.ts";

installErrorCapture();

// Start the worker (which fetches and compiles the WASM core) before React renders.
const emulatorPromise = Emulator.create();

// Dev only: inspect the running emulator from the console (`await __gamekid`).
if (import.meta.env.DEV) Object.assign(globalThis, { __gamekid: emulatorPromise });

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App emulatorPromise={emulatorPromise} />
  </StrictMode>,
);
