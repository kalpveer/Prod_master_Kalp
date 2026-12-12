-- Foundry desk: overview stats and a full per-account record.
-- Safe to run more than once. Access is still only via is_admin().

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
        u.last_sign_in_at,
        coalesce(i.used, 0) as idea_used,
        coalesce(i.extra_slots, 0) as idea_extra,
        coalesce(i.free_limit, 3) as idea_free,
        coalesce(g.used, 0) as grants_used,
        coalesce(g.extra_slots, 0) as grants_extra,
        coalesce(g.free_limit, 3) as grants_free,
        (select count(*)::int from public.idea_reports r where r.user_id = p.id) as idea_count,
        (select count(*)::int from public.grant_runs r where r.user_id = p.id) as grant_count,
        (select count(*)::int from public.slot_orders o where o.user_id = p.id and o.status = 'paid') as paid_count
      from public.profiles p
      left join auth.users u on u.id = p.id
      left join public.account_quotas i on i.user_id = p.id and i.module = 'idea'
      left join public.account_quotas g on g.user_id = p.id and g.module = 'grants'
      where v_q = ''
         or lower(coalesce(p.email, '')) like '%' || v_q || '%'
         or lower(coalesce(p.username, '')) like '%' || v_q || '%'
         or coalesce(p.phone, '') like '%' || v_q || '%'
      order by p.created_at desc
      limit 400
    ) t
  ), '[]'::jsonb);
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

create or replace function public.admin_account_record(p_user_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_account jsonb;
begin
  perform public.assert_admin();
  if p_user_id is null then
    raise exception 'Pick an account.' using errcode = 'P0001';
  end if;

  select to_jsonb(t) into v_account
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
      u.last_sign_in_at,
      u.email_confirmed_at,
      coalesce(i.used, 0) as idea_used,
      coalesce(i.extra_slots, 0) as idea_extra,
      coalesce(i.free_limit, 3) as idea_free,
      coalesce(g.used, 0) as grants_used,
      coalesce(g.extra_slots, 0) as grants_extra,
      coalesce(g.free_limit, 3) as grants_free
    from public.profiles p
    left join auth.users u on u.id = p.id
    left join public.account_quotas i on i.user_id = p.id and i.module = 'idea'
    left join public.account_quotas g on g.user_id = p.id and g.module = 'grants'
    where p.id = p_user_id
  ) t;

  if v_account is null then
    raise exception 'That account was not found.' using errcode = 'P0001';
  end if;

  return jsonb_build_object(
    'account', v_account,
    'reports', coalesce((
      select jsonb_agg(to_jsonb(r) order by r.created_at desc)
      from (
        select
          id,
          created_at,
          completed_at,
          status,
          startup_name,
          title,
          idea,
          audience,
          different,
          stage,
          revenue,
          verdict,
          iq,
          deck_name,
          error,
          share_id,
          markdown
        from public.idea_reports
        where user_id = p_user_id
        order by created_at desc
        limit 80
      ) r
    ), '[]'::jsonb),
    'grants', coalesce((
      select jsonb_agg(to_jsonb(r) order by r.created_at desc)
      from (
        select
          id,
          created_at,
          idea_report_id,
          venture,
          stage,
          sector,
          state,
          applicant,
          ready_count,
          matches
        from public.grant_runs
        where user_id = p_user_id
        order by created_at desc
        limit 80
      ) r
    ), '[]'::jsonb),
    'orders', coalesce((
      select jsonb_agg(to_jsonb(r) order by r.created_at desc)
      from (
        select
          id,
          created_at,
          paid_at,
          module,
          pack_id,
          slots,
          amount_paise,
          currency,
          status,
          provider,
          provider_order_id,
          provider_payment_id
        from public.slot_orders
        where user_id = p_user_id
        order by created_at desc
        limit 80
      ) r
    ), '[]'::jsonb),
    'redemptions', coalesce((
      select jsonb_agg(to_jsonb(r) order by r.created_at desc)
      from (
        select
          s.id,
          s.created_at,
          s.code,
          s.module,
          s.slots,
          c.note
        from public.slot_redemptions s
        left join public.slot_codes c on c.code = s.code
        where s.user_id = p_user_id
        order by s.created_at desc
        limit 80
      ) r
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.admin_enable_idea_share(p_report_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  tok text;
begin
  perform public.assert_admin();
  select share_id into tok
  from public.idea_reports
  where id = p_report_id and status = 'done';

  if not found then
    raise exception 'That report was not found or is not finished.' using errcode = 'P0001';
  end if;
  if tok is not null then
    return tok;
  end if;

  tok := replace(gen_random_uuid()::text, '-', '');
  update public.idea_reports set share_id = tok where id = p_report_id;
  return tok;
end;
$$;

revoke all on function public.admin_overview() from public, anon;
revoke all on function public.admin_account_record(uuid) from public, anon;
revoke all on function public.admin_enable_idea_share(uuid) from public, anon;

grant execute on function public.admin_list_accounts(text) to authenticated;
grant execute on function public.admin_overview() to authenticated;
grant execute on function public.admin_account_record(uuid) to authenticated;
grant execute on function public.admin_enable_idea_share(uuid) to authenticated;
