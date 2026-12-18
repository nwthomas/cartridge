#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

git submodule update --init vendor/mgba
bun install --frozen-lockfile

# Postgres (local dev database)
if ! docker ps --format '{{.Names}}' | grep -q '^cartridge-pg$'; then
  if docker ps -a --format '{{.Names}}' | grep -q '^cartridge-pg$'; then
    docker start cartridge-pg
  else
    docker run -d --name cartridge-pg \
      -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=cartridge \
      -p 5432:5432 postgres:16-alpine
  fi
  for i in $(seq 1 30); do
    docker exec cartridge-pg pg_isready -U postgres >/dev/null 2>&1 && break
    sleep 1
  done
fi

# .env with local defaults (no real secrets needed for local dev)
if [ ! -f .env ]; then
  cat > .env <<'ENVEOF'
ALLOWED_EMAILS=dev@example.com
DATABASE_URL=postgres://postgres:postgres@localhost:5432/cartridge
RESEND_EMAIL_FROM=Cartridge <onboarding@resend.dev>
ENVEOF
fi

bun scripts/migrate.ts
