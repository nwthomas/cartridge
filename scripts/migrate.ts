// Applies db/migrations/*.sql in name order, once each, each in its own transaction.
// Applied migrations are recorded in schema_migrations. Usage: `make migrate`
// (reads DATABASE_URL from .env / the environment).
import { readdir } from "node:fs/promises";
import postgres from "postgres";

const url = process.env.DATABASE_URL?.trim();
if (!url) {
  console.error("migrate: DATABASE_URL is not set");
  process.exit(1);
}

const dir = new URL("../db/migrations/", import.meta.url);
const sql = postgres(url, { max: 1, onnotice: () => {} });
try {
  await sql`create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`;
  const applied = new Set((await sql<{ name: string }[]>`select name from schema_migrations`).map((r) => r.name));
  const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();
  let ran = 0;
  for (const file of files) {
    if (applied.has(file)) continue;
    const body = await Bun.file(new URL(file, dir)).text();
    await sql.begin(async (tx) => {
      await tx.unsafe(body);
      await tx`insert into schema_migrations (name) values (${file})`;
    });
    console.log(`migrate: applied ${file}`);
    ran++;
  }
  console.log(ran ? `migrate: ${ran} applied` : "migrate: up to date");
} finally {
  await sql.end();
}
