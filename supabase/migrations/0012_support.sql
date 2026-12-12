-- Customer support threads for Validate and Grants, visible in Foundry.
-- Safe to run more than once.

create table if not exists public.support_threads (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users (id) on delete cascade,
  tool             text not null check (tool in ('idea', 'grants', 'account')),
  subject          text not null,
  status           text not null default 'open' check (status in ('open', 'waiting', 'closed')),
  last_message_at  timestamptz not null default now(),
  last_preview     text not null default '',
  unread_staff     boolean not null default true,
  unread_user      boolean not null default false,
  created_at       timestamptz not null default now()
);

create index if not exists support_threads_staff_idx
  on public.support_threads (status, last_message_at desc);

create index if not exists support_threads_user_idx
  on public.support_threads (user_id, last_message_at desc);

create table if not exists public.support_messages (
  id          uuid primary key default gen_random_uuid(),
  thread_id   uuid not null references public.support_threads (id) on delete cascade,
  author_id   uuid not null references auth.users (id) on delete cascade,
  from_staff  boolean not null default false,
  body        text not null,
  created_at  timestamptz not null default now()
);

create index if not exists support_messages_thread_idx
  on public.support_messages (thread_id, created_at);

alter table public.support_threads enable row level security;
alter table public.support_messages enable row level security;

drop policy if exists "support_threads_select" on public.support_threads;
create policy "support_threads_select" on public.support_threads
  for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists "support_messages_select" on public.support_messages;
create policy "support_messages_select" on public.support_messages
  for select to authenticated
  using (
    exists (
      select 1 from public.support_threads t
      where t.id = thread_id and (t.user_id = auth.uid() or public.is_admin())
    )
  );

do $$
begin
  alter publication supabase_realtime add table public.support_threads;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.support_messages;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

create or replace function public.support_assert_sender()
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_banned boolean;
begin
  if v_user is null then
    raise exception 'Sign in to contact support.' using errcode = 'P0001';
  end if;
  select coalesce(banned, false) into v_banned from public.profiles where id = v_user;
  if coalesce(v_banned, false) then
    raise exception 'This account is suspended.' using errcode = 'P0001';
  end if;
  return v_user;
end;
$$;

revoke all on function public.support_assert_sender() from public, anon, authenticated;

create or replace function public.support_clean_body(p_body text)
returns text
language plpgsql
immutable
as $$
declare
  v text := trim(both from coalesce(p_body, ''));
begin
  if length(v) < 2 then
    raise exception 'Write a bit more so we know how to help.' using errcode = 'P0001';
  end if;
  if length(v) > 4000 then
    raise exception 'Keep the message under 4,000 characters.' using errcode = 'P0001';
  end if;
  return v;
end;
$$;

revoke all on function public.support_clean_body(text) from public, anon, authenticated;

create or replace function public.support_my_threads()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_user uuid := public.support_assert_sender();
begin
  return coalesce((
    select jsonb_agg(row_to_json(t) order by t.last_message_at desc)
    from (
      select id, tool, subject, status, last_message_at, last_preview, unread_user, created_at
      from public.support_threads
      where user_id = v_user
      order by last_message_at desc
      limit 50
    ) t
  ), '[]'::jsonb);
end;
$$;

create or replace function public.support_unread_count()
returns integer
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    return 0;
  end if;
  return (
    select count(*)::int from public.support_threads
    where user_id = v_user and unread_user
  );
end;
$$;

create or replace function public.support_thread_messages(p_thread_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := public.support_assert_sender();
  v_staff boolean := public.is_admin();
  v_owner uuid;
begin
  select user_id into v_owner from public.support_threads where id = p_thread_id;
  if v_owner is null then
    raise exception 'That conversation was not found.' using errcode = 'P0001';
  end if;
  if v_owner <> v_user and not v_staff then
    raise exception 'That conversation was not found.' using errcode = 'P0001';
  end if;

  if v_owner = v_user then
    update public.support_threads set unread_user = false where id = p_thread_id;
  elsif v_staff then
    update public.support_threads set unread_staff = false where id = p_thread_id;
  end if;

  return coalesce((
    select jsonb_agg(row_to_json(m) order by m.created_at)
    from (
      select id, author_id, from_staff, body, created_at
      from public.support_messages
      where thread_id = p_thread_id
      order by created_at
      limit 200
    ) m
  ), '[]'::jsonb);
end;
$$;

create or replace function public.support_start_thread(p_tool text, p_body text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := public.support_assert_sender();
  v_tool text := coalesce(nullif(p_tool, ''), 'account');
  v_body text := public.support_clean_body(p_body);
  v_id uuid;
begin
  if v_tool not in ('idea', 'grants', 'account') then
    raise exception 'Pick Validate, Grants, or Account.' using errcode = 'P0001';
  end if;

  insert into public.support_threads (user_id, tool, subject, last_preview, unread_staff, unread_user, status)
  values (v_user, v_tool, left(v_body, 72), left(v_body, 140), true, false, 'open')
  returning id into v_id;

  insert into public.support_messages (thread_id, author_id, from_staff, body)
  values (v_id, v_user, false, v_body);

  return jsonb_build_object('id', v_id);
end;
$$;

create or replace function public.support_send_message(p_thread_id uuid, p_body text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := public.support_assert_sender();
  v_staff boolean := public.is_admin();
  v_owner uuid;
  v_status text;
  v_body text := public.support_clean_body(p_body);
  v_from_staff boolean;
begin
  select user_id, status into v_owner, v_status
  from public.support_threads
  where id = p_thread_id
  for update;

  if v_owner is null then
    raise exception 'That conversation was not found.' using errcode = 'P0001';
  end if;
  if v_owner <> v_user and not v_staff then
    raise exception 'That conversation was not found.' using errcode = 'P0001';
  end if;

  v_from_staff := v_staff and v_owner <> v_user;

  insert into public.support_messages (thread_id, author_id, from_staff, body)
  values (p_thread_id, v_user, v_from_staff, v_body);

  update public.support_threads
  set last_message_at = now(),
      last_preview = left(v_body, 140),
      unread_staff = not v_from_staff,
      unread_user = v_from_staff,
      status = case
        when v_from_staff then 'waiting'
        else 'open'
      end
  where id = p_thread_id;
end;
$$;

create or replace function public.admin_support_list(p_query text, p_status text, p_user_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_q text := lower(trim(coalesce(p_query, '')));
  v_status text := nullif(trim(coalesce(p_status, '')), '');
begin
  perform public.assert_admin();
  return coalesce((
    select jsonb_agg(row_to_json(t) order by t.last_message_at desc)
    from (
      select
        s.id,
        s.user_id,
        s.tool,
        s.subject,
        s.status,
        s.last_message_at,
        s.last_preview,
        s.unread_staff,
        s.created_at,
        p.email,
        p.username,
        p.phone
      from public.support_threads s
      join public.profiles p on p.id = s.user_id
      where (p_user_id is null or s.user_id = p_user_id)
        and (v_status is null or v_status = 'all' or s.status = v_status)
        and (
          v_q = ''
          or lower(s.subject) like '%' || v_q || '%'
          or lower(coalesce(p.email, '')) like '%' || v_q || '%'
          or lower(coalesce(p.username, '')) like '%' || v_q || '%'
        )
      order by s.unread_staff desc, s.last_message_at desc
      limit 200
    ) t
  ), '[]'::jsonb);
end;
$$;

create or replace function public.admin_support_set_status(p_thread_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.assert_admin();
  if p_status not in ('open', 'waiting', 'closed') then
    raise exception 'Unknown status.' using errcode = 'P0001';
  end if;
  update public.support_threads
  set status = p_status,
      unread_staff = case when p_status = 'closed' then false else unread_staff end
  where id = p_thread_id;
  if not found then
    raise exception 'That conversation was not found.' using errcode = 'P0001';
  end if;
end;
$$;

create or replace function public.admin_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.assert_admin();
  return jsonb_build_object(
    'people', (select count(*)::int from public.profiles),
    'admins', (select count(*)::int from public.profiles where role = 'admin'),
    'banned', (select count(*)::int from public.profiles where banned),
    'unlimited', (select count(*)::int from public.profiles where god_mode),
    'validations', (select count(*)::int from public.idea_reports),
    'validations_done', (select count(*)::int from public.idea_reports where status = 'done'),
    'grants', (select count(*)::int from public.grant_runs),
    'paid_orders', (select count(*)::int from public.slot_orders where status = 'paid'),
    'codes_active', (select count(*)::int from public.slot_codes where active),
    'support_open', (select count(*)::int from public.support_threads where status = 'open'),
    'support_unread', (select count(*)::int from public.support_threads where unread_staff and status <> 'closed'),
    'recent', coalesce((
      select jsonb_agg(row_to_json(x) order by x.created_at desc)
      from (
        select * from (
          select
            'idea'::text as kind,
            r.id,
            r.user_id,
            p.email,
            p.username,
            coalesce(nullif(r.startup_name, ''), nullif(r.title, ''), left(r.idea, 80)) as label,
            r.status,
            r.created_at
          from public.idea_reports r
          join public.profiles p on p.id = r.user_id
          union all
          select
            'grants'::text,
            r.id,
            r.user_id,
            p.email,
            p.username,
            r.venture,
            'done',
            r.created_at
          from public.grant_runs r
          join public.profiles p on p.id = r.user_id
        ) y
        order by created_at desc
        limit 24
      ) x
    ), '[]'::jsonb)
  );
end;
$$;

grant select on table public.support_threads to authenticated;
grant select on table public.support_messages to authenticated;

revoke all on function public.support_my_threads() from public, anon;
revoke all on function public.support_unread_count() from public, anon;
revoke all on function public.support_thread_messages(uuid) from public, anon;
revoke all on function public.support_start_thread(text, text) from public, anon;
revoke all on function public.support_send_message(uuid, text) from public, anon;
revoke all on function public.admin_support_list(text, text, uuid) from public, anon;
revoke all on function public.admin_support_set_status(uuid, text) from public, anon;

grant execute on function public.support_my_threads() to authenticated;
grant execute on function public.support_unread_count() to authenticated;
grant execute on function public.support_thread_messages(uuid) to authenticated;
grant execute on function public.support_start_thread(text, text) to authenticated;
grant execute on function public.support_send_message(uuid, text) to authenticated;
grant execute on function public.admin_support_list(text, text, uuid) to authenticated;
grant execute on function public.admin_support_set_status(uuid, text) to authenticated;
grant execute on function public.admin_overview() to authenticated;
