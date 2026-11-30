
create table rate_limit_hits (
  bucket text not null,
  key text not null,
  created_at timestamptz not null default now()
);
create index rate_limit_hits_lookup on rate_limit_hits (bucket, key, created_at);
create index rate_limit_hits_created on rate_limit_hits (created_at);
