"use client";

import dynamic from "next/dynamic";

// The whole app is browser-only (Web Workers, AudioWorklet, IndexedDB, canvas).
export const ClientApp = dynamic(() => import("../ui/App").then((m) => m.App), {
  ssr: false,
});
