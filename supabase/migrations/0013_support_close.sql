-- Closed conversations stay closed. Closed chats are removed 7 days after closing.
-- Safe to run more than once.

alter table public.support_threads
  add column if not exists closed_at timestamptz;

create or replace function public.support_purge_expired()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n int;
begin
  delete from public.support_threads
  where status = 'closed'
    and closed_at is not null
    and closed_at < now() - interval '7 days';
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function public.support_purge_expired() from public, anon;
grant execute on function public.support_purge_expired() to authenticated;

create or replace function public.support_my_threads()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := public.support_assert_sender();
begin
  perform public.support_purge_expired();
  return coalesce((
    select jsonb_agg(row_to_json(t) order by t.last_message_at desc)
    from (
      select id, tool, subject, status, last_message_at, last_preview, unread_user, created_at, closed_at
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
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    return 0;
  end if;
  perform public.support_purge_expired();
  return (
    select count(*)::int from public.support_threads
    where user_id = v_user and unread_user
  );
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
  perform public.support_purge_expired();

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
  if v_status = 'closed' then
    raise exception 'This conversation is closed and cannot be reopened.' using errcode = 'P0001';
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
security definer
set search_path = public
as $$
declare
  v_q text := lower(trim(coalesce(p_query, '')));
  v_status text := nullif(trim(coalesce(p_status, '')), '');
begin
  perform public.assert_admin();
  perform public.support_purge_expired();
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
        s.closed_at,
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
declare
  v_status text;
begin
  perform public.assert_admin();
  if p_status <> 'closed' then
    raise exception 'A closed conversation cannot be reopened.' using errcode = 'P0001';
  end if;

  select status into v_status
  from public.support_threads
  where id = p_thread_id
  for update;

  if v_status is null then
    raise exception 'That conversation was not found.' using errcode = 'P0001';
  end if;
  if v_status = 'closed' then
    return;
  end if;

  update public.support_threads
  set status = 'closed',
      closed_at = now(),
      unread_staff = false,
      unread_user = false
  where id = p_thread_id;
end;
$$;

grant execute on function public.support_my_threads() to authenticated;
grant execute on function public.support_unread_count() to authenticated;
grant execute on function public.support_send_message(uuid, text) to authenticated;
grant execute on function public.admin_support_list(text, text, uuid) to authenticated;
grant execute on function public.admin_support_set_status(uuid, text) to authenticated;
