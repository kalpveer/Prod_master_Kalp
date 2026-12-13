-- Site-wide maintenance and a broadcast on Validate / Grants.
-- Safe to run more than once. Writes stay behind is_admin().

create table if not exists public.site_settings (
  id int primary key default 1 check (id = 1),
  maintenance boolean not null default false,
  broadcast text not null default '',
  updated_at timestamptz not null default now(),
  updated_by uuid
);

insert into public.site_settings (id)
values (1)
on conflict (id) do nothing;

alter table public.site_settings enable row level security;

revoke all on table public.site_settings from public, anon, authenticated;
grant all on table public.site_settings to service_role;

create or replace function public.site_status()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'maintenance', coalesce((select maintenance from public.site_settings where id = 1), false),
    'broadcast', coalesce((select trim(broadcast) from public.site_settings where id = 1), ''),
    'updated_at', (select updated_at from public.site_settings where id = 1)
  );
$$;

create or replace function public.admin_set_site_status(p_maintenance boolean, p_broadcast text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_broadcast text := trim(coalesce(p_broadcast, ''));
begin
  perform public.assert_admin();
  if char_length(v_broadcast) > 400 then
    raise exception 'Keep the broadcast under 400 characters.' using errcode = 'P0001';
  end if;

  insert into public.site_settings (id, maintenance, broadcast, updated_at, updated_by)
  values (1, coalesce(p_maintenance, false), v_broadcast, now(), auth.uid())
  on conflict (id) do update
    set maintenance = excluded.maintenance,
        broadcast = excluded.broadcast,
        updated_at = now(),
        updated_by = excluded.updated_by;

  return public.site_status();
end;
$$;

revoke all on function public.site_status() from public;
revoke all on function public.admin_set_site_status(boolean, text) from public, anon;

grant execute on function public.site_status() to anon, authenticated;
grant execute on function public.admin_set_site_status(boolean, text) to authenticated;
