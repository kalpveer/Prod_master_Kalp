import { corsHeaders, json } from '../_shared/cors.ts';
import { ConfigError, getAdmin, requireUser } from '../_shared/admin.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  try {
    const user = await requireUser(req);
    if (!user) return json({ error: 'Please sign in to continue.' }, 401);

    const body = await req.json().catch(() => ({}));
    const module = String(body.module || '');
    const packId = String(body.packId || '');
    if (module !== 'idea' && module !== 'grants') return json({ error: 'Pick Validate or Grants.' }, 400);
    if (!packId) return json({ error: 'Pick a slot pack.' }, 400);

    const admin = getAdmin();
    const { data: pack, error: packError } = await admin
      .from('slot_packs')
      .select('id, module, slots, amount_paise, label, active')
      .eq('id', packId)
      .maybeSingle();
    if (packError || !pack || !pack.active) return json({ error: 'That slot pack is not available.' }, 400);
    if (pack.module !== 'any' && pack.module !== module) return json({ error: 'That pack is for the other tool.' }, 400);

    const keyId = Deno.env.get('RAZORPAY_KEY_ID') || '';
    const keySecret = Deno.env.get('RAZORPAY_KEY_SECRET') || '';

    const { data: order, error: orderError } = await admin
      .from('slot_orders')
      .insert({
        user_id: user.id,
        module,
        pack_id: pack.id,
        slots: pack.slots,
        amount_paise: pack.amount_paise,
        currency: 'INR',
        status: 'pending',
        provider: keyId && keySecret ? 'razorpay' : 'checkout',
      })
      .select('id')
      .single();
    if (orderError || !order) return json({ error: 'Could not start checkout. Please try again.' }, 500);

    if (!keyId || !keySecret) {
      return json({
        ready: true,
        mode: 'checkout',
        orderId: order.id,
        amountPaise: pack.amount_paise,
        currency: 'INR',
        slots: pack.slots,
        label: pack.label,
      });
    }

    const auth = btoa(`${keyId}:${keySecret}`);
    const razorpay = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amount: pack.amount_paise,
        currency: 'INR',
        receipt: order.id,
        notes: { module, user_id: user.id, slots: String(pack.slots), pack_id: pack.id },
      }),
    });
    const created = await razorpay.json().catch(() => null) as { id?: string; error?: { description?: string } } | null;
    if (!razorpay.ok || !created?.id) {
      await admin.from('slot_orders').update({ status: 'failed' }).eq('id', order.id);
      console.error('[slot-checkout] razorpay', created?.error?.description || razorpay.status);
      return json({ error: 'Checkout could not be opened. Please try again.' }, 502);
    }

    await admin.from('slot_orders').update({ provider_order_id: created.id }).eq('id', order.id);

    return json({
      ready: true,
      mode: 'razorpay',
      orderId: order.id,
      keyId,
      razorpayOrderId: created.id,
      amountPaise: pack.amount_paise,
      currency: 'INR',
      slots: pack.slots,
      label: pack.label,
    });
  } catch (e) {
    if (e instanceof ConfigError) return json({ error: 'Checkout is not configured yet.' }, 500);
    console.error('[slot-checkout]', e);
    return json({ error: 'Something went wrong. Please try again.' }, 500);
  }
});
