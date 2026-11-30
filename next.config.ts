import type { NextConfig } from "next";

const dev = process.env.NODE_ENV !== "production";

function storageOrigins(): string[] {
  const endpoint = process.env.S3_ENDPOINT?.trim();
  if (!endpoint) return [];
  const url = new URL(endpoint);
  const bucket = process.env.S3_BUCKET?.trim();
  const pathStyle = process.env.S3_FORCE_PATH_STYLE?.trim().toLowerCase() !== "false";
  return pathStyle || !bucket ? [url.origin] : [`${url.protocol}//${bucket}.${url.host}`];
}

const csp = [
  "default-src 'self'",
  // 'wasm-unsafe-eval' compiles the emulator core.
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  ["connect-src 'self'", ...storageOrigins(), ...(dev ? ["ws:"] : [])].join(" "),
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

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
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
        ],
      },
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }] },
      { source: "/audio-worklet.js", headers: [{ key: "Cache-Control", value: "no-cache" }] },
    ];
  },
};

export default config;
