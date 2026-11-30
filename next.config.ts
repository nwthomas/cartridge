import type { NextConfig } from "next";

// SharedArrayBuffer (frame + audio buffers shared with the emulator worker) requires
// cross-origin isolation, so every response carries COOP/COEP. Private site: nothing
// may be indexed either.
const everyResponse = [
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Embedder-Policy", value: "require-corp" },
  { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive, nosnippet, noimageindex" },
];

const config: NextConfig = {
  reactStrictMode: true,
  // `make typecheck` runs TypeScript 7 (tsgo) directly; Next's built-in check needs the
  // TypeScript 5 JS API, which TS 7 doesn't ship.
  typescript: { ignoreBuildErrors: true },
  turbopack: {
    // Emscripten's `new URL(".", import.meta.url)` (the script's folder, worked out at
    // runtime) looks like an asset reference to Turbopack. mgba.wasm resolves separately.
    ignoreIssue: [{ path: "**/src/core/wasm/mgba.js", title: /Module not found/ }],
  },
  async headers() {
    return [
      { source: "/:path*", headers: everyResponse },
      // Must always be revalidated so updates reach installed PWAs.
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }] },
      { source: "/audio-worklet.js", headers: [{ key: "Cache-Control", value: "no-cache" }] },
    ];
  },
};

export default config;
