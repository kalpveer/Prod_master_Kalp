import { corsHeaders, json } from '../_shared/cors.ts';
import { ConfigError, getAdmin, requireUser } from '../_shared/admin.ts';
import { cashfreeCreds, cashfreeGetOrder, cashfreeKeysError, cashfreePaidPaymentId, paiseFromRupees } from '../_shared/cashfree.ts';

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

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
    const orderId = String(body.orderId || '');
    if (!orderId) return json({ error: 'Payment confirmation was incomplete.' }, 400);

    const admin = getAdmin();
    const { data: order } = await admin
      .from('slot_orders')
      .select('id, user_id, provider, provider_order_id, amount_paise, status')
      .eq('id', orderId)
      .maybeSingle();
    if (!order || order.user_id !== user.id) return json({ error: 'That order was not found.' }, 404);
    if (order.provider !== 'cashfree') return json({ error: 'That order was not found.' }, 404);

    const cfOrderId = order.provider_order_id || order.id;
    let paid = false;
    let amountPaise = 0;
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const fetched = await cashfreeGetOrder(cfOrderId);
      const status = String(fetched.data?.order_status || '').toUpperCase();
      amountPaise = paiseFromRupees(Number(fetched.data?.order_amount || 0));
      if (status === 'PAID') {
        paid = true;
        break;
      }
      if (attempt < 11) await wait(1000);
    }

    if (!paid) return json({ error: 'Payment was not completed. Try again.' }, 409);
    if (amountPaise && amountPaise !== Number(order.amount_paise)) {
      return json({ error: 'Payment could not be verified.' }, 400);
    }

    const paymentId = await cashfreePaidPaymentId(cfOrderId) || 'cashfree';
    const { data, error } = await admin.rpc('fulfill_slot_order', {
      p_order_id: order.id,
      p_payment_id: paymentId,
    });
    if (error || !data) {
      console.error('[slot-fulfill]', error?.message);
      return json({ error: 'Payment was received, but the slots could not be added. Contact us with your payment reference.' }, 500);
    }
    return json(data);
  } catch (e) {
    if (e instanceof ConfigError) return json({ error: 'Checkout is not configured yet.' }, 500);
    console.error('[slot-fulfill]', e);
    return json({ error: 'Something went wrong. Please try again.' }, 500);
  }
});
