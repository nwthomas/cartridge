// Registers the service worker (production only: it would cache dev builds) and hands
// it every same-origin URL loaded so far, including the emulator worker's, so the app
// works offline after the first visit.

function sameOriginResources(): string[] {
  return performance
    .getEntriesByType("resource")
    .map((entry) => entry.name)
    .filter((name) => name.startsWith(location.origin));
}

export async function registerServiceWorker(extraUrls: () => Promise<string[]> = async () => []): Promise<void> {
  if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
  try {
    await navigator.serviceWorker.register("/sw.js", { scope: "/" });
    const registration = await navigator.serviceWorker.ready;
    const urls = [location.href, ...sameOriginResources(), ...(await extraUrls())];
    registration.active?.postMessage({ type: "cache-urls", urls: [...new Set(urls)] });
  } catch (error) {
    console.error("cartridge: service worker registration failed", error);
  }
}
