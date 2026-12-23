import * as Sentry from "@sentry/nextjs";

// Edge runtime SDK, loaded from instrumentation.ts register().
Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  tracesSampleRate: process.env.NODE_ENV === "development" ? 1.0 : 0.1,
});
