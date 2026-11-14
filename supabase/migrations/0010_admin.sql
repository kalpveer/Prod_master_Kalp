-- Admin role, bans, and god mode.
-- Safe to run more than once.
--
-- After this, make your own account an admin in the SQL editor
-- (this editor is allowed to set the role; the app is not):
--
--   update public.profiles
--   set role = 'admin'
--   where lower(email) = 'you@productica.in';

alter table public.profiles
  add column if not exists role text not null default 'user';

alter table public.profiles
  drop constraint if exists profiles_role_check;

alter table public.profiles
  add constraint profiles_role_check check (role in ('user', 'admin'));

alter table public.profiles
  add column if not exists banned boolean not null default false;

alter table public.profiles
  add column if not exists god_mode boolean not null default false;

create or replace function public.protect_profile_privileges()
returns trigger
language plpgsql
as $$
begin
  if auth.uid() is null or public.is_admin() then
    return new;
  end if;
  if new.role is distinct from old.role
     or new.banned is distinct from old.banned
     or new.god_mode is distinct from old.god_mode then
    raise exception 'You cannot change account privileges.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_protect_privileges on public.profiles;
create trigger profiles_protect_privileges
  before update on public.profiles
  for each row execute function public.protect_profile_privileges();

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin' and banned = false
  );
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

create or replace function public.assert_admin()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Admin access is required.' using errcode = 'P0001';
  end if;
end;
$$;

revoke all on function public.assert_admin() from public, anon, authenticated;

-- God mode skips the slot cap. A banned account cannot start a run.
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
  v_god boolean;
  v_banned boolean;
begin
  if tg_op <> 'INSERT' then
    return new;
  end if;
  if new.status not in ('running', 'done') then
    return new;
  end if;

  select coalesce(god_mode, false), coalesce(banned, false)
    into v_god, v_banned
  from public.profiles
  where id = new.user_id;

  if coalesce(v_banned, false) then
    raise exception 'ACCOUNT_BANNED'
      using errcode = 'P0001',
            hint = 'This account is suspended.';
  end if;
  if coalesce(v_god, false) then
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
  v_god boolean;
  v_banned boolean;
begin
  if tg_op <> 'INSERT' then
    return new;
  end if;

  select coalesce(god_mode, false), coalesce(banned, false)
    into v_god, v_banned
  from public.profiles
  where id = new.user_id;

  if coalesce(v_banned, false) then
    raise exception 'ACCOUNT_BANNED'
      using errcode = 'P0001',
            hint = 'This account is suspended.';
  end if;
  if coalesce(v_god, false) then
    return new;
  end if;

  perform public.ensure_account_quotas(new.user_id);

  select used, free_limit, extra_slots into v_used, v_free, v_extra
  from public.account_quotas
  where user_id = new.user_id and module = 'grants'
  for update;

  if coalesce(v_used, 0) >= coalesce(v_free, 3) + coalesce(v_extra, 0) then
    raise exception 'GRANT_QUOTA_EXCEEDED'
      using errcode = 'P0001',
            hint = 'This account has used its grant matches.';
  end if;

  return new;
end;
$$;

create or replace function public.admin_list_accounts(p_query text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_q text := lower(trim(coalesce(p_query, '')));
begin
  perform public.assert_admin();
  return coalesce((
    select jsonb_agg(row_to_json(t) order by t.created_at desc)
    from (
      select
        p.id,
        p.email,
        p.username,
        p.phone,
        p.role,
        p.banned,
        p.god_mode,
        p.created_at,
        coalesce(i.used, 0) as idea_used,
        coalesce(i.extra_slots, 0) as idea_extra,
        coalesce(i.free_limit, 3) as idea_free,
        coalesce(g.used, 0) as grants_used,
        coalesce(g.extra_slots, 0) as grants_extra,
        coalesce(g.free_limit, 3) as grants_free
      from public.profiles p
      left join public.account_quotas i on i.user_id = p.id and i.module = 'idea'
      left join public.account_quotas g on g.user_id = p.id and g.module = 'grants'
      where v_q = ''
         or lower(coalesce(p.email, '')) like '%' || v_q || '%'
         or lower(coalesce(p.username, '')) like '%' || v_q || '%'
         or coalesce(p.phone, '') like '%' || v_q || '%'
      order by p.created_at desc
      limit 200
    ) t
  ), '[]'::jsonb);
end;
$$;

create or replace function public.admin_set_slots(
  p_user_id uuid,
  p_module text,
  p_extra integer,
  p_used integer
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.assert_admin();
  if p_module not in ('idea', 'grants') then
    raise exception 'Pick Validate or Grants.' using errcode = 'P0001';
  end if;
  if p_extra is null or p_used is null or p_extra < 0 or p_used < 0 then
    raise exception 'Slots cannot be negative.' using errcode = 'P0001';
  end if;
  perform public.ensure_account_quotas(p_user_id);
  update public.account_quotas
  set extra_slots = p_extra,
      used = p_used,
      updated_at = now()
  where user_id = p_user_id and module = p_module;
end;
$$;

create or replace function public.admin_set_god_mode(p_user_id uuid, p_on boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.assert_admin();
  update public.profiles
  set god_mode = coalesce(p_on, false)
  where id = p_user_id;
  if not found then
    raise exception 'That account was not found.' using errcode = 'P0001';
  end if;
end;
$$;

create or replace function public.admin_set_role(p_user_id uuid, p_role text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admins int;
begin
  perform public.assert_admin();
  if p_role not in ('user', 'admin') then
    raise exception 'Unknown role.' using errcode = 'P0001';
  end if;
  if p_user_id = auth.uid() and p_role <> 'admin' then
    raise exception 'You cannot remove your own admin role.' using errcode = 'P0001';
  end if;
  select count(*) into v_admins from public.profiles where role = 'admin';
  if p_role <> 'admin' and v_admins <= 1 and exists (
    select 1 from public.profiles where id = p_user_id and role = 'admin'
  ) then
    raise exception 'Keep at least one admin.' using errcode = 'P0001';
  end if;
  update public.profiles set role = p_role where id = p_user_id;
end;
$$;

create or replace function public.admin_set_banned(p_user_id uuid, p_banned boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.assert_admin();
  if p_user_id = auth.uid() then
    raise exception 'You cannot suspend your own account.' using errcode = 'P0001';
  end if;
  update public.profiles
  set banned = coalesce(p_banned, false)
  where id = p_user_id;
  if not found then
    raise exception 'That account was not found.' using errcode = 'P0001';
  end if;
  update auth.users
  set banned_until = case when coalesce(p_banned, false) then now() + interval '100 years' else null end
  where id = p_user_id;
end;
$$;

create or replace function public.admin_delete_account(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.assert_admin();
  if p_user_id = auth.uid() then
    raise exception 'You cannot delete your own account.' using errcode = 'P0001';
  end if;
  delete from auth.users where id = p_user_id;
end;
$$;

create or replace function public.admin_list_codes()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.assert_admin();
  return coalesce((
    select jsonb_agg(row_to_json(t) order by t.created_at desc)
    from (
      select code, module, slots, max_redemptions, redeemed_count, active, expires_at, note, created_at
      from public.slot_codes
      order by created_at desc
      limit 300
    ) t
  ), '[]'::jsonb);
end;
$$;

create or replace function public.admin_save_code(
  p_code text,
  p_module text,
  p_slots integer,
  p_max integer,
  p_active boolean
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
begin
  perform public.assert_admin();
  if length(v_code) < 4 then
    raise exception 'Use at least 4 letters or numbers.' using errcode = 'P0001';
  end if;
  if p_module not in ('idea', 'grants', 'any') then
    raise exception 'Pick a tool for this code.' using errcode = 'P0001';
  end if;
  if p_slots < 1 or p_max < 1 then
    raise exception 'Slots and uses must be at least 1.' using errcode = 'P0001';
  end if;
  insert into public.slot_codes (code, module, slots, max_redemptions, active, note)
  values (v_code, p_module, p_slots, p_max, coalesce(p_active, true), 'Added from the admin panel')
  on conflict (code) do update set
    module = excluded.module,
    slots = excluded.slots,
    max_redemptions = excluded.max_redemptions,
    active = excluded.active;
end;
$$;

create or replace function public.admin_delete_code(p_code text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
begin
  perform public.assert_admin();
  delete from public.slot_redemptions where code = v_code;
  delete from public.slot_codes where code = v_code;
end;
$$;

revoke all on function public.admin_list_accounts(text) from public, anon;
revoke all on function public.admin_set_slots(uuid, text, integer, integer) from public, anon;
revoke all on function public.admin_set_god_mode(uuid, boolean) from public, anon;
revoke all on function public.admin_set_role(uuid, text) from public, anon;
revoke all on function public.admin_set_banned(uuid, boolean) from public, anon;
revoke all on function public.admin_delete_account(uuid) from public, anon;
revoke all on function public.admin_list_codes() from public, anon;
revoke all on function public.admin_save_code(text, text, integer, integer, boolean) from public, anon;
revoke all on function public.admin_delete_code(text) from public, anon;

grant execute on function public.admin_list_accounts(text) to authenticated;
grant execute on function public.admin_set_slots(uuid, text, integer, integer) to authenticated;
grant execute on function public.admin_set_god_mode(uuid, boolean) to authenticated;
grant execute on function public.admin_set_role(uuid, text) to authenticated;
grant execute on function public.admin_set_banned(uuid, boolean) to authenticated;
grant execute on function public.admin_delete_account(uuid) to authenticated;
grant execute on function public.admin_list_codes() to authenticated;
grant execute on function public.admin_save_code(text, text, integer, integer, boolean) to authenticated;
grant execute on function public.admin_delete_code(text) to authenticated;
