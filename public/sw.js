// Cartridge service worker: makes the installed app start and play offline.
//
// - Pages: network first, falling back to the cached copy offline.
// - /_next/static/*, icons: cache first (Next fingerprints these, so they never change).
// - Unversioned files (worklet, manifest, favicon): network first, cached fallback.
// - API routes and other origins (presigned S3 URLs) are never cached; downloaded ROMs
//   live in IndexedDB instead.
//
// Every response served from here gets COOP/COEP added: without them a cached page
// isn't cross-origin isolated, and SharedArrayBuffer (the emulator) stops working.

const CACHE = "cartridge-v1";
const SHELL = [
  "/",
  "/audio-worklet.js",
  "/manifest.webmanifest",
  "/favicon.svg",
  "/icons/icon-192.png",
  "/fonts/Pretendo.ttf",
];

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE).then((cache) => Promise.all(SHELL.map((url) => store(cache, url)))));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

// The page sends the URLs it (and the emulator worker) loaded before this worker took
// control, so the first visit is enough to work offline.
self.addEventListener("message", (event) => {
  if (event.data?.type !== "cache-urls" || !Array.isArray(event.data.urls)) return;
  const urls = event.data.urls.filter(cacheable);
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await Promise.all(urls.map((url) => store(cache, url)));
      await pruneOldBuilds(cache, urls);
    })(),
  );
});

// Next.js fingerprints build files, so every deploy adds new ones. Keep only those the
// running version loaded; anything else under /_next/static/ is from an older deploy.
async function pruneOldBuilds(cache, urls) {
  const current = new Set(urls.map((url) => new URL(url, self.location.origin).pathname));
  for (const request of await cache.keys()) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith("/_next/static/") && !current.has(pathname)) await cache.delete(request);
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request, new URL("/", url).href));
  } else if (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname.startsWith("/fonts/")
  ) {
    event.respondWith(cacheFirst(request));
  } else if (cacheable(url.href)) {
    event.respondWith(networkFirst(request));
  }
});

function cacheable(href) {
  const url = new URL(href, self.location.origin);
  return (
    url.origin === self.location.origin &&
    !url.pathname.startsWith("/api/") &&
    !url.pathname.startsWith("/_next/webpack-hmr") &&
    url.pathname !== "/sw.js"
  );
}

/** Fetches and caches a URL, skipping errors and redirects (e.g. to /login). */
async function store(cache, url) {
  try {
    const response = await fetch(url, { cache: "no-cache" });
    if (response.ok && !response.redirected) await cache.put(url, response);
  } catch {
    // Offline or blocked: try again on a later visit.
  }
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return isolated(cached);
  const response = await fetch(request);
  if (response.ok) (await caches.open(CACHE)).put(request, response.clone());
  return isolated(response);
}

async function networkFirst(request, fallbackUrl) {
  try {
    const response = await fetch(request);
    if (response.ok && !response.redirected) (await caches.open(CACHE)).put(request, response.clone());
    return isolated(response);
  } catch (error) {
    const cached =
      (await caches.match(request, { ignoreSearch: true })) || (fallbackUrl && (await caches.match(fallbackUrl)));
    if (cached) return isolated(cached);
    throw error;
  }
}

function isolated(response) {
  if (response.type === "opaque" || response.type === "opaqueredirect" || response.status === 0) return response;
  const headers = new Headers(response.headers);
  headers.set("Cross-Origin-Opener-Policy", "same-origin");
  headers.set("Cross-Origin-Embedder-Policy", "require-corp");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
