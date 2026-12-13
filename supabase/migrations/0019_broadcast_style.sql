-- Banner or toast for the Foundry broadcast. Safe to run more than once.

alter table public.site_settings
  add column if not exists broadcast_style text not null default 'banner';

alter table public.site_settings
  drop constraint if exists site_settings_broadcast_style_check;

alter table public.site_settings
  add constraint site_settings_broadcast_style_check
  check (broadcast_style in ('banner', 'toast'));

update public.site_settings
set broadcast_style = 'banner'
where broadcast_style is null or broadcast_style not in ('banner', 'toast');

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
    'broadcast_style', coalesce((select broadcast_style from public.site_settings where id = 1), 'banner'),
    'updated_at', (select updated_at from public.site_settings where id = 1)
  );
$$;

drop function if exists public.admin_set_site_status(boolean, text);

create or replace function public.admin_set_site_status(p_maintenance boolean, p_broadcast text, p_style text default 'banner')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_broadcast text := trim(coalesce(p_broadcast, ''));
  v_style text := lower(trim(coalesce(p_style, 'banner')));
begin
  perform public.assert_admin();
  if char_length(v_broadcast) > 400 then
    raise exception 'Keep the broadcast under 400 characters.' using errcode = 'P0001';
  end if;
  if v_style not in ('banner', 'toast') then
    v_style := 'banner';
  end if;

  insert into public.site_settings (id, maintenance, broadcast, broadcast_style, updated_at, updated_by)
  values (1, coalesce(p_maintenance, false), v_broadcast, v_style, now(), auth.uid())
  on conflict (id) do update
    set maintenance = excluded.maintenance,
        broadcast = excluded.broadcast,
        broadcast_style = excluded.broadcast_style,
        updated_at = now(),
        updated_by = excluded.updated_by;

  return public.site_status();
end;
$$;

revoke all on function public.site_status() from public;
revoke all on function public.admin_set_site_status(boolean, text, text) from public, anon;

grant execute on function public.site_status() to anon, authenticated;
grant execute on function public.admin_set_site_status(boolean, text, text) to authenticated;
