-- Undo screenshot attachments if they were added. Safe if they never were.

drop function if exists public.support_start_thread(text, text, text);
drop function if exists public.support_send_message(uuid, text, text);
drop function if exists public.support_clean_image(text);

alter table public.support_messages
  drop column if exists image_url;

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
  perform public.support_purge_expired();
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

grant execute on function public.support_start_thread(text, text) to authenticated;
grant execute on function public.support_send_message(uuid, text) to authenticated;
grant execute on function public.support_thread_messages(uuid) to authenticated;
