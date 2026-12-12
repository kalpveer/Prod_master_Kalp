-- Extra Validate / Grants slots: priced packs, payment orders, and redeem codes.
-- Safe to run more than once. Apply in the Supabase SQL editor after 0005.
--
-- Add a code later (no app deploy required):
--   insert into public.slot_codes (code, module, slots, max_redemptions, note)
--   values ('WELCOME1', 'any', 1, 1, 'single-use, either tool');
-- module is 'idea', 'grants', or 'any' (redeemed on the tool the person is using).
-- Raise max_redemptions for a shared promo. Set expires_at to cut it off.

alter table public.account_quotas
  add column if not exists extra_slots integer not null default 0;

alter table public.account_quotas
  drop constraint if exists account_quotas_extra_slots_check;

alter table public.account_quotas
  add constraint account_quotas_extra_slots_check check (extra_slots >= 0);

-- ───────────────────────── priced packs ─────────────────────────
create table if not exists public.slot_packs (
  id            text primary key,
  module        text not null check (module in ('idea', 'grants', 'any')),
  slots         integer not null check (slots > 0),
  amount_paise  integer not null check (amount_paise > 0),
  label         text not null,
  sort_order    integer not null default 0,
  active        boolean not null default true
);

alter table public.slot_packs enable row level security;

drop policy if exists "slot_packs_select_active" on public.slot_packs;
create policy "slot_packs_select_active" on public.slot_packs
  for select to authenticated using (active = true);

insert into public.slot_packs (id, module, slots, amount_paise, label, sort_order)
values
  ('slot_1', 'any', 1, 9900, '1 slot', 1),
  ('slot_5', 'any', 5, 39900, '5 slots', 2),
  ('slot_10', 'any', 10, 69900, '10 slots', 3)
on conflict (id) do update set
  slots = excluded.slots,
  amount_paise = excluded.amount_paise,
  label = excluded.label,
  sort_order = excluded.sort_order,
  active = true;

-- ───────────────────────── orders (checkout) ─────────────────────────
create table if not exists public.slot_orders (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null references auth.users (id) on delete cascade,
  module               text not null check (module in ('idea', 'grants')),
  pack_id              text not null,
  slots                integer not null check (slots > 0),
  amount_paise         integer not null check (amount_paise > 0),
  currency             text not null default 'INR',
  status               text not null default 'pending' check (status in ('pending', 'paid', 'failed')),
  provider             text,
  provider_order_id    text,
  provider_payment_id  text,
  created_at           timestamptz not null default now(),
  paid_at              timestamptz
);

create index if not exists slot_orders_user_idx
  on public.slot_orders (user_id, created_at desc);

alter table public.slot_orders enable row level security;

drop policy if exists "slot_orders_select_own" on public.slot_orders;
create policy "slot_orders_select_own" on public.slot_orders
  for select to authenticated using (auth.uid() = user_id);

-- ───────────────────────── redeem codes ─────────────────────────
create table if not exists public.slot_codes (
  code              text primary key,
  module            text not null default 'any' check (module in ('idea', 'grants', 'any')),
  slots             integer not null check (slots > 0),
  max_redemptions   integer not null default 1 check (max_redemptions > 0),
  redeemed_count    integer not null default 0 check (redeemed_count >= 0),
  active            boolean not null default true,
  expires_at        timestamptz,
  note              text,
  created_at        timestamptz not null default now()
);

alter table public.slot_codes enable row level security;
-- No select policy: codes stay server-side. service_role bypasses RLS.

create table if not exists public.slot_redemptions (
  id          uuid primary key default gen_random_uuid(),
  code        text not null references public.slot_codes (code),
  user_id     uuid not null references auth.users (id) on delete cascade,
  module      text not null check (module in ('idea', 'grants')),
  slots       integer not null check (slots > 0),
  created_at  timestamptz not null default now(),
  unique (code, user_id)
);

alter table public.slot_redemptions enable row level security;

drop policy if exists "slot_redemptions_select_own" on public.slot_redemptions;
create policy "slot_redemptions_select_own" on public.slot_redemptions
  for select to authenticated using (auth.uid() = user_id);

-- ───────────────────────── quota cap includes extras ─────────────────────────
create or replace function public.enforce_idea_quota()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_used int;
  v_free int;
  v_extra int;
  v_running int;
begin
  if tg_op <> 'INSERT' then
    return new;
  end if;
  if new.status not in ('running', 'done') then
    return new;
  end if;

  perform public.ensure_account_quotas(new.user_id);

  select used, free_limit, extra_slots into v_used, v_free, v_extra
  from public.account_quotas
  where user_id = new.user_id and module = 'idea'
  for update;

  select count(*) into v_running
  from public.idea_reports
  where user_id = new.user_id and status = 'running';

  if coalesce(v_used, 0) + coalesce(v_running, 0) >= coalesce(v_free, 3) + coalesce(v_extra, 0) then
    raise exception 'IDEA_QUOTA_EXCEEDED'
      using errcode = 'P0001',
            hint = 'This account has used its idea validations.';
  end if;

  return new;
end;
$$;

create or replace function public.enforce_grant_quota()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_used int;
  v_free int;
  v_extra int;
begin
  if tg_op <> 'INSERT' then
    return new;
  end if;

  perform public.ensure_account_quotas(new.user_id);

  select used, free_limit, extra_slots into v_used, v_free, v_extra
  from public.account_quotas
  where user_id = new.user_id and module = 'grants'
  for update;

  if coalesce(v_used, 0) >= coalesce(v_free, 25) + coalesce(v_extra, 0) then
    raise exception 'GRANT_QUOTA_EXCEEDED'
      using errcode = 'P0001',
            hint = 'This account has used its grant matches.';
  end if;

  return new;
end;
$$;

drop trigger if exists grant_runs_enforce_quota on public.grant_runs;
create trigger grant_runs_enforce_quota
  before insert on public.grant_runs
  for each row execute function public.enforce_grant_quota();

-- Marks an order paid and adds slots once. Only the checkout function (service role) may call this.
create or replace function public.fulfill_slot_order(p_order_id uuid, p_payment_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.slot_orders%rowtype;
  v_used int;
  v_free int;
  v_extra int;
begin
  select * into v from public.slot_orders where id = p_order_id for update;
  if not found then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0001';
  end if;

  if v.status = 'paid' then
    select used, free_limit, extra_slots into v_used, v_free, v_extra
    from public.account_quotas
    where user_id = v.user_id and module = v.module;
    return jsonb_build_object(
      'used', coalesce(v_used, 0),
      'free', coalesce(v_free, 0),
      'extra', coalesce(v_extra, 0),
      'limit', coalesce(v_free, 0) + coalesce(v_extra, 0)
    );
  end if;

  if v.status <> 'pending' then
    raise exception 'ORDER_NOT_PENDING' using errcode = 'P0001';
  end if;

  update public.slot_orders
  set status = 'paid',
      provider_payment_id = nullif(trim(p_payment_id), ''),
      paid_at = now()
  where id = v.id;

  perform public.ensure_account_quotas(v.user_id);

  update public.account_quotas
  set extra_slots = extra_slots + v.slots,
      updated_at = now()
  where user_id = v.user_id and module = v.module
  returning used, free_limit, extra_slots into v_used, v_free, v_extra;

  return jsonb_build_object(
    'used', coalesce(v_used, 0),
    'free', coalesce(v_free, 0),
    'extra', coalesce(v_extra, 0),
    'limit', coalesce(v_free, 0) + coalesce(v_extra, 0)
  );
end;
$$;

revoke all on function public.fulfill_slot_order(uuid, text) from public, anon, authenticated;
grant execute on function public.fulfill_slot_order(uuid, text) to service_role;

create or replace function public.redeem_slot_code(p_code text, p_module text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_norm text;
  v_code public.slot_codes%rowtype;
  v_used int;
  v_free int;
  v_extra int;
begin
  if v_user is null then
    raise exception 'Sign in to redeem a code.' using errcode = 'P0001';
  end if;
  if p_module not in ('idea', 'grants') then
    raise exception 'Pick Validate or Grants before redeeming.' using errcode = 'P0001';
  end if;

  v_norm := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  if length(v_norm) < 4 then
    raise exception 'Enter the full code.' using errcode = 'P0001';
  end if;

  perform public.ensure_account_quotas(v_user);

  select * into v_code from public.slot_codes where code = v_norm for update;
  if not found or not v_code.active then
    raise exception 'That code is not valid.' using errcode = 'P0001';
  end if;
  if v_code.module not in (p_module, 'any') then
    raise exception 'That code is for the other tool.' using errcode = 'P0001';
  end if;
  if v_code.expires_at is not null and v_code.expires_at <= now() then
    raise exception 'That code has expired.' using errcode = 'P0001';
  end if;
  if v_code.redeemed_count >= v_code.max_redemptions then
    raise exception 'That code has already been used.' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.slot_redemptions where code = v_norm and user_id = v_user
  ) then
    raise exception 'You already redeemed this code.' using errcode = 'P0001';
  end if;

  insert into public.slot_redemptions (code, user_id, module, slots)
  values (v_norm, v_user, p_module, v_code.slots);

  update public.slot_codes
  set redeemed_count = redeemed_count + 1
  where code = v_norm;

  update public.account_quotas
  set extra_slots = extra_slots + v_code.slots,
      updated_at = now()
  where user_id = v_user and module = p_module
  returning used, free_limit, extra_slots into v_used, v_free, v_extra;

  return jsonb_build_object(
    'used', coalesce(v_used, 0),
    'free', coalesce(v_free, 0),
    'extra', coalesce(v_extra, 0),
    'limit', coalesce(v_free, 0) + coalesce(v_extra, 0),
    'added', v_code.slots
  );
end;
$$;

revoke all on function public.redeem_slot_code(text, text) from public, anon;
grant execute on function public.redeem_slot_code(text, text) to authenticated;
