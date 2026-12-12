import { corsHeaders, json } from '../_shared/cors.ts';
import { ConfigError, getAdmin } from '../_shared/admin.ts';
import {
  cashfreeCreds,
  cashfreeGetOrder,
  cashfreePaidPaymentId,
  paiseFromRupees,
  verifyCashfreeWebhook,
} from '../_shared/cashfree.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  // Cashfree's dashboard Test often hits GET/HEAD or an unsigned POST.
  if (req.method === 'GET' || req.method === 'HEAD') return json({ ok: true });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  try {
    const raw = await req.text();
    const signature = req.headers.get('x-webhook-signature') || '';
    const timestamp = req.headers.get('x-webhook-timestamp') || '';
    if (!signature || !timestamp) return json({ received: true });

    const { appId, secret } = cashfreeCreds();
    if (!appId || !secret) return json({ received: true });

    const ok = await verifyCashfreeWebhook(signature, timestamp, raw, secret);
    if (!ok) {
      console.error('[slot-cashfree-webhook] bad signature');
      return json({ received: true });
    }

    let payload: {
      type?: string;
      data?: {
        order?: { order_id?: string; order_amount?: number };
        payment?: { cf_payment_id?: string | number; payment_status?: string };
      };
    } = {};
    try {
      payload = raw ? JSON.parse(raw) : {};
    } catch {
      return json({ received: true });
    }
    const type = String(payload.type || '');
    const cfOrderId = String(payload.data?.order?.order_id || '');
    if (!cfOrderId) return json({ received: true });
    if (type && type !== 'PAYMENT_SUCCESS_WEBHOOK') return json({ received: true });

    const fetched = await cashfreeGetOrder(cfOrderId);
    if (String(fetched.data?.order_status || '').toUpperCase() !== 'PAID') {
      return json({ received: true });
    }

    const admin = getAdmin();
    const select = 'id, provider, provider_order_id, amount_paise, status';
    const byId = await admin.from('slot_orders').select(select).eq('id', cfOrderId).maybeSingle();
    const byProvider = byId.data
      ? byId
      : await admin.from('slot_orders').select(select).eq('provider_order_id', cfOrderId).maybeSingle();
    const order = byProvider.data;
    if (!order || order.provider !== 'cashfree') return json({ received: true });

    const amountPaise = paiseFromRupees(Number(fetched.data?.order_amount || payload.data?.order?.order_amount || 0));
    if (amountPaise && amountPaise !== Number(order.amount_paise)) {
      console.error('[slot-cashfree-webhook] amount mismatch', order.id);
      return json({ error: 'Amount mismatch.' }, 400);
    }

    const paymentId = String(payload.data?.payment?.cf_payment_id || '') || await cashfreePaidPaymentId(cfOrderId) || 'cashfree';
    const { error } = await admin.rpc('fulfill_slot_order', {
      p_order_id: order.id,
      p_payment_id: paymentId,
    });
    if (error) {
      console.error('[slot-cashfree-webhook]', error.message);
      return json({ error: 'Could not add slots.' }, 500);
    }
    return json({ received: true, paid: true });
  } catch (e) {
    if (e instanceof ConfigError) return json({ received: true });
    console.error('[slot-cashfree-webhook]', e);
    return json({ received: true });
  }
});
