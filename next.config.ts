import type { NextConfig } from "next";

const config: NextConfig = {
  reactStrictMode: true,
  // `make typecheck` runs TypeScript 7, whose JS API Next's built-in check can't use.
  typescript: { ignoreBuildErrors: true },
  turbopack: {
    // Emscripten's `new URL(".", import.meta.url)` looks like a missing asset to Turbopack.
    ignoreIssue: [{ path: "**/src/core/wasm/mgba.js", title: /Module not found/ }],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // COOP/COEP: SharedArrayBuffer (shared with the emulator worker) needs cross-origin isolation.
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Cross-Origin-Embedder-Policy", value: "require-corp" },
          { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive, nosnippet, noimageindex" },
        ],
      },
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }] },
      { source: "/audio-worklet.js", headers: [{ key: "Cache-Control", value: "no-cache" }] },
    ];
  },
};

export default config;
