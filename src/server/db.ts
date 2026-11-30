// The Postgres connection (DATABASE_URL), created on first use. No server-only import:
// the proxy checks sessions with it.
import postgres from "postgres";

let client: postgres.Sql | null = null;

export class DatabaseNotConfiguredError extends Error {
  constructor() {
    super("Sign-in isn't configured: set DATABASE_URL");
    this.name = "DatabaseNotConfiguredError";
  }
}

export function db(): postgres.Sql {
  if (client) return client;
  const url = process.env.DATABASE_URL?.trim();
  if (!url) throw new DatabaseNotConfiguredError();
  // prepare: false works behind transaction-mode poolers (Neon, Supabase, PgBouncer).
  client = postgres(url, { max: 5, prepare: false, idle_timeout: 20, onnotice: () => {} });
  return client;
}
