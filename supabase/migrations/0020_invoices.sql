-- Sequential invoice numbers on paid slot orders.
-- Safe to run more than once.

create sequence if not exists public.slot_invoice_seq;

alter table public.slot_orders
  add column if not exists invoice_no text;

create unique index if not exists slot_orders_invoice_no_uidx
  on public.slot_orders (invoice_no)
  where invoice_no is not null;

create or replace function public.next_slot_invoice_no()
returns text
language sql
as $$
  select 'PCAI/' || to_char((now() at time zone 'Asia/Kolkata'), 'YYYY') || '/' || lpad(nextval('public.slot_invoice_seq')::text, 4, '0');
$$;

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
    if v.invoice_no is null then
      update public.slot_orders
      set invoice_no = public.next_slot_invoice_no()
      where id = v.id;
    end if;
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
      paid_at = now(),
      invoice_no = coalesce(invoice_no, public.next_slot_invoice_no())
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

do $$
declare
  r record;
begin
  for r in
    select id
    from public.slot_orders
    where status = 'paid' and invoice_no is null
    order by coalesce(paid_at, created_at), created_at
  loop
    update public.slot_orders
    set invoice_no = public.next_slot_invoice_no()
    where id = r.id;
  end loop;
end $$;

revoke all on function public.fulfill_slot_order(uuid, text) from public, anon, authenticated;
grant execute on function public.fulfill_slot_order(uuid, text) to service_role;
revoke all on function public.next_slot_invoice_no() from public, anon, authenticated;
