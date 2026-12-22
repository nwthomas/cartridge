import * as Sentry from "@sentry/nextjs";

// Next.js loads this on server start; pull in the right SDK for the runtime.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./sentry.server.config");
  }
  if (process.env.NEXT_RUNTIME === "edge") {
    await import("./sentry.edge.config");
  }
}

// Capture errors thrown in Server Components, proxies, and middleware.
export const onRequestError = Sentry.captureRequestError;
