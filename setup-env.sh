#!/usr/bin/env bash
# Idempotent dev-environment setup for nwthomas/cartridge.
# NOTE: the provided DATABASE_URL env var is malformed ("ostgresql://...") and its
# Supabase tenant is unreachable, so a local Postgres is used via /workspace/.env.
# Env vars (DATABASE_URL) override .env, so DB-touching commands must run as:
#   env -u DATABASE_URL bun scripts/migrate.ts   (etc.)
set -euo pipefail
cd /workspace

# 1. PostgreSQL server
if ! command -v pg_isready >/dev/null || ! dpkg -s postgresql-19 >/dev/null 2>&1; then
  apt-get update -q
  DEBIAN_FRONTEND=noninteractive apt-get install -y -q postgresql-19
fi
service postgresql start || true
for _ in 1 2 3 4 5; do pg_isready -q && break || sleep 2; done
pg_isready

# 2. Roles/databases (idempotent)
su postgres -c "psql -tAc \"select 1 from pg_roles where rolname='cartridge'\"" | grep -q 1 \
  || echo "create role cartridge" | su postgres -c psql
su postgres -c "psql -tAc \"select 1 from pg_database where datname='cartridge'\"" | grep -q 1 \
  || su postgres -c "psql -c 'create database cartridge owner cartridge'"
su postgres -c "psql -tAc \"select 1 from pg_database where datname='cartridge_test'\"" | grep -q 1 \
  || su postgres -c "psql -c 'create database cartridge_test owner cartridge'"

# 3. .env (keep existing if present; sync role password to it)
if [ ! -f .env ]; then
  PW=$(openssl rand -hex 16)
  cat > .env <<EOF
ALLOWED_EMAILS=${ALLOWED_EMAILS}
DATABASE_URL=postgresql://cartridge:${PW}@localhost:5432/cartridge
TEST_DATABASE_URL=postgresql://cartridge:${PW}@localhost:5432/cartridge_test
RESEND_API_KEY=${RESEND_API_KEY}
RESEND_EMAIL_FROM=
S3_ENDPOINT=${S3_ENDPOINT}
S3_BUCKET=${S3_BUCKET}
S3_REGION=${S3_REGION}
S3_ACCESS_KEY_ID=${S3_ACCESS_KEY}
S3_SECRET_ACCESS_KEY=${S3_SECRET_ACCESS_KEY}
EOF
  chmod 600 .env
fi
DBPW=$(sed -n 's|^DATABASE_URL=postgresql://cartridge:\(.*\)@.*|\1|p' .env)
su postgres -c "psql -c \"alter role cartridge with password '$DBPW'\"" >/dev/null

# 4. Submodule + dependencies
git submodule update --init vendor/mgba
bun install --frozen-lockfile

# 5. Migrations (main + throwaway test DB); unset the broken provided DATABASE_URL
env -u DATABASE_URL bun scripts/migrate.ts
env -u DATABASE_URL DATABASE_URL=$(sed -n 's|^TEST_DATABASE_URL=||p' .env) bun scripts/migrate.ts

echo "setup-env: done"