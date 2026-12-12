-- Validate and Grants each include 3 slots. They are not shared.
-- A grant match spends a Grants slot whether the idea was already validated
-- or entered on the Grants page.
-- Safe to run more than once, including after the earlier shared-pool draft.

create or replace function public.ensure_account_quotas(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.account_quotas (user_id, module, used, free_limit)
  values
    (p_user_id, 'idea', 0, 3),
    (p_user_id, 'grants', 0, 3)
  on conflict (user_id, module) do nothing;
end;
$$;

update public.account_quotas
set free_limit = 3,
    updated_at = now()
where module = 'grants'
  and free_limit = 25;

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

  if coalesce(v_used, 0) >= coalesce(v_free, 3) + coalesce(v_extra, 0) then
    raise exception 'GRANT_QUOTA_EXCEEDED'
      using errcode = 'P0001',
            hint = 'This account has used its grant matches.';
  end if;

  return new;
end;
$$;

drop function if exists public.shared_slots_allow(uuid, text);
