-- Staff can list every paid invoice. Safe to run more than once.

create or replace function public.admin_list_invoices()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.assert_admin();
  return coalesce((
    select jsonb_agg(to_jsonb(t) order by t.paid_at desc nulls last)
    from (
      select
        o.id,
        o.user_id,
        o.created_at,
        o.paid_at,
        o.module,
        o.pack_id,
        o.slots,
        o.amount_paise,
        o.currency,
        o.status,
        o.invoice_no,
        o.provider,
        o.provider_order_id,
        o.provider_payment_id,
        p.email,
        p.username,
        p.phone
      from public.slot_orders o
      join public.profiles p on p.id = o.user_id
      where o.status = 'paid'
      order by o.paid_at desc nulls last
      limit 400
    ) t
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.admin_list_invoices() from public, anon;
grant execute on function public.admin_list_invoices() to authenticated;
