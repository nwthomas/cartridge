import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import stylex from "@stylexjs/unplugin/vite";

// SharedArrayBuffer (frame + audio buffers shared with the emulator worker)
// requires cross-origin isolation. Every response must carry these headers.
// Private site: also tell crawlers not to index anything (matches vercel.json).
const headers = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "require-corp",
  "X-Robots-Tag": "noindex, nofollow, noarchive, nosnippet, noimageindex",
};

export default defineConfig({
  plugins: [stylex({ useCSSLayers: true }), react()],
  server: { headers },
  preview: { headers },
  worker: { format: "es" },
  build: { target: "es2023" },
});
