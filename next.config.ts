import { withSentryConfig } from "@sentry/nextjs/config";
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

// The Sentry DSN is a public ingest URL; derive its origin so the browser SDK
// can post envelopes without a CSP violation. Empty when no DSN is configured.
function sentryOrigins(): string[] {
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN?.trim();
  if (!dsn) return [];
  try {
    return [new URL(dsn).origin];
  } catch {
    return [];
  }
}

const csp = [
  "default-src 'self'",
  // 'wasm-unsafe-eval' compiles the emulator core. va.vercel-scripts.com serves
  // the Vercel Analytics script outside Vercel (dev / non-Vercel deploys).
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${dev ? " 'unsafe-eval'" : ""} https://va.vercel-scripts.com`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  [
    "connect-src 'self'",
    ...storageOrigins(),
    ...sentryOrigins(),
    "https://va.vercel-scripts.com",
    ...(dev ? ["ws:"] : []),
  ].join(" "),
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

// Source-map upload + auto-instrumentation need a Sentry project. Only wrap when
// the owner has configured one, so CI and local builds stay untouched; the SDK
// still initializes from instrumentation.ts either way.
const sentryOrg = process.env.SENTRY_ORG?.trim();
const sentryProject = process.env.SENTRY_PROJECT?.trim();

export default sentryOrg && sentryProject
  ? withSentryConfig(config, {
      org: sentryOrg,
      project: sentryProject,
      silent: !process.env.CI,
      authToken: process.env.SENTRY_AUTH_TOKEN,
    })
  : config;
