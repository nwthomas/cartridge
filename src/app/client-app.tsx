"use client";

import dynamic from "next/dynamic";

// The whole handheld is browser-only (Web Workers, WebGL, AudioWorklet, IndexedDB).
export const ClientApp = dynamic(() => import("../gamekid/Gamekid").then((m) => m.Gamekid), {
  ssr: false,
});
