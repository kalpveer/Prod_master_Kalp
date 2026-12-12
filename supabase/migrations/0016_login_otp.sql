-- Email OTP after password. Server (service role) only. Safe to run more than once.

create table if not exists public.login_otps (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  email         text not null,
  code_hash     text not null,
  access_token  text not null,
  refresh_token text not null,
  attempts      integer not null default 0,
  last_sent_at  timestamptz not null default now(),
  expires_at    timestamptz not null,
  created_at    timestamptz not null default now()
);

create index if not exists login_otps_user_idx on public.login_otps (user_id);
create index if not exists login_otps_expires_idx on public.login_otps (expires_at);

alter table public.login_otps enable row level security;

revoke all on table public.login_otps from public, anon, authenticated;
grant all on table public.login_otps to service_role;
