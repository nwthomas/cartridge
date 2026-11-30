-- Accounts sign in with a one-time code sent by email: no passwords are stored.

create table accounts (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email)),
  created_at timestamptz not null default now(),
  last_login_at timestamptz
);

-- One row per code sent. Only a hash of the code is kept; a code is single-use,
-- short-lived, and locked after a few wrong guesses.
create table login_codes (
  id bigint generated always as identity primary key,
  email text not null,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);
create index login_codes_email_created on login_codes (email, created_at desc);

-- The session cookie holds a random token; only its SHA-256 is stored here.
create table sessions (
  token_hash text primary key,
  account_id uuid not null references accounts (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  last_seen_at timestamptz not null default now()
);
create index sessions_account on sessions (account_id);
