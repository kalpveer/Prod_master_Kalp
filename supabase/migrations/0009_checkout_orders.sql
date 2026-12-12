-- Lets a signed-in account start and complete checkout before the card
-- gateway is connected. Prices still come from slot_packs.
-- Safe to run more than once.

create or replace function public.start_slot_checkout(p_module text, p_pack_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_pack public.slot_packs%rowtype;
  v_order uuid;
begin
  if v_user is null then
    raise exception 'Sign in to continue.' using errcode = 'P0001';
  end if;
  if p_module not in ('idea', 'grants') then
    raise exception 'Pick Validate or Grants.' using errcode = 'P0001';
  end if;

  select * into v_pack
  from public.slot_packs
  where id = p_pack_id and active
  limit 1;

  if not found then
    raise exception 'That slot pack is not available.' using errcode = 'P0001';
  end if;
  if v_pack.module not in ('any', p_module) then
    raise exception 'That pack is for the other tool.' using errcode = 'P0001';
  end if;

  insert into public.slot_orders (
    user_id, module, pack_id, slots, amount_paise, currency, status, provider
  ) values (
    v_user, p_module, v_pack.id, v_pack.slots, v_pack.amount_paise, 'INR', 'pending', 'checkout'
  )
  returning id into v_order;

  return jsonb_build_object(
    'ready', true,
    'mode', 'checkout',
    'orderId', v_order,
    'amountPaise', v_pack.amount_paise,
    'currency', 'INR',
    'slots', v_pack.slots,
    'label', v_pack.label
  );
end;
$$;

create or replace function public.complete_slot_checkout(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_order public.slot_orders%rowtype;
begin
  if v_user is null then
    raise exception 'Sign in to continue.' using errcode = 'P0001';
  end if;

  select * into v_order
  from public.slot_orders
  where id = p_order_id
  for update;

  if not found or v_order.user_id <> v_user or v_order.provider <> 'checkout' then
    raise exception 'That order was not found.' using errcode = 'P0001';
  end if;

  return public.fulfill_slot_order(p_order_id, 'checkout');
end;
$$;

revoke all on function public.start_slot_checkout(text, text) from public, anon;
revoke all on function public.complete_slot_checkout(uuid) from public, anon;
grant execute on function public.start_slot_checkout(text, text) to authenticated;
grant execute on function public.complete_slot_checkout(uuid) to authenticated;
