-- Cashfree is the only checkout. Stop the earlier path that could mark
-- an order paid without a gateway. Safe to run more than once.

revoke all on function public.start_slot_checkout(text, text) from public, anon, authenticated;
revoke all on function public.complete_slot_checkout(uuid) from public, anon, authenticated;
