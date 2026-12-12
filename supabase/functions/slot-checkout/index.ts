import { corsHeaders, json } from '../_shared/cors.ts';
import { ConfigError, getAdmin, requireUser } from '../_shared/admin.ts';
import {
  cashfreeCreateOrder,
  cashfreeCreds,
  cashfreeEnv,
  cashfreeKeysError,
  cashfreePhone,
  isLocalOrigin,
  liveReturnUrl,
  rupeesFromPaise,
  safeOrigin,
} from '../_shared/cashfree.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  try {
    const user = await requireUser(req);
    if (!user) return json({ error: 'Please sign in to continue.' }, 401);

    const { appId, secret } = cashfreeCreds();
    const keysError = cashfreeKeysError();
    if (!appId || !secret || keysError) return json({ error: keysError || 'Checkout is not configured yet.' }, 503);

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

    const { data: profile } = await admin
      .from('profiles')
      .select('phone, username, email')
      .eq('id', user.id)
      .maybeSingle();

    const phone = cashfreePhone(profile?.phone || (user.user_metadata?.phone as string | undefined));
    const email = String(profile?.email || user.email || '').trim();
    if (!phone) return json({ error: 'Add a phone number on your account before paying.' }, 400);
    if (!email) return json({ error: 'Add an email on your account before paying.' }, 400);

    const origin = safeOrigin(body.origin) || safeOrigin(req.headers.get('origin'));
    const returnPath = String(body.returnPath || '/').startsWith('/') ? String(body.returnPath || '/') : '/';
    if (origin && isLocalOrigin(origin) && cashfreeEnv() === 'production') {
      return json({ error: 'Live checkout works on productica.in. Redeem a code here, or pay on the live site.' }, 400);
    }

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
        provider: 'cashfree',
      })
      .select('id')
      .single();
    if (orderError || !order) return json({ error: 'Could not start checkout. Please try again.' }, 500);

    const supabaseUrl = (Deno.env.get('SUPABASE_URL') || '').replace(/\/$/, '');
    const returnUrl = liveReturnUrl(origin, returnPath, order.id);
    const created = await cashfreeCreateOrder({
      order_id: order.id,
      order_amount: rupeesFromPaise(pack.amount_paise),
      order_currency: 'INR',
      order_note: pack.label,
      customer_details: {
        customer_id: user.id,
        customer_name: String(profile?.username || user.user_metadata?.username || 'Productica').slice(0, 80),
        customer_email: email,
        customer_phone: phone,
      },
      order_meta: {
        ...(returnUrl ? { return_url: returnUrl } : {}),
        ...(supabaseUrl ? { notify_url: `${supabaseUrl}/functions/v1/slot-cashfree-webhook` } : {}),
      },
      order_tags: {
        module,
        pack_id: pack.id,
        slots: String(pack.slots),
      },
    }, order.id);

    if (!created.ok || !created.data?.payment_session_id) {
      await admin.from('slot_orders').update({ status: 'failed' }).eq('id', order.id);
      const detail = created.data?.message || created.data?.code || String(created.status);
      console.error('[slot-checkout] cashfree', detail);
      return json({ error: 'Checkout could not be opened. Please try again.' }, 502);
    }

    await admin.from('slot_orders').update({
      provider_order_id: created.data.order_id || order.id,
    }).eq('id', order.id);

    return json({
      ready: true,
      mode: 'cashfree',
      orderId: order.id,
      paymentSessionId: created.data.payment_session_id,
      cashfreeEnv: cashfreeEnv(),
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
