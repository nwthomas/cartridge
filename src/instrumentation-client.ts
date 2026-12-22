import * as Sentry from "@sentry/nextjs";

// Browser SDK. Turbopack ignores sentry.client.config.ts, so the client init
// lives in instrumentation-client.ts (see docs.sentry.io Next.js App Router).
// The DSN is optional: with it unset, Sentry stays silent and sends nothing.
Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  // Capture all errors in dev, sample a slice of performance traces in prod.
  tracesSampleRate: process.env.NODE_ENV === "development" ? 1.0 : 0.1,
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
