import postgres from "postgres";

let client: postgres.Sql | null = null;

export function db(): postgres.Sql {
  if (client) return client;
  const url = process.env.DATABASE_URL?.trim();
  if (!url) throw new Error("Sign-in isn't configured: set DATABASE_URL");
  // prepare: false works behind transaction-mode poolers (Neon, Supabase, PgBouncer).
  client = postgres(url, { max: 5, prepare: false, idle_timeout: 20, onnotice: () => {} });
  return client;
}
