import { corsHeaders, json } from '../_shared/cors.ts';
import { ConfigError, getAdmin, requireUser } from '../_shared/admin.ts';

async function signatureMatches(orderId: string, paymentId: string, signature: string, secret: string) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${orderId}|${paymentId}`));
  const hex = [...new Uint8Array(mac)].map(b => b.toString(16).padStart(2, '0')).join('');
  return hex === signature;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  try {
    const user = await requireUser(req);
    if (!user) return json({ error: 'Please sign in to continue.' }, 401);

    const secret = Deno.env.get('RAZORPAY_KEY_SECRET') || '';
    const body = await req.json().catch(() => ({}));
    const orderId = String(body.orderId || '');

    if (body.mode === 'checkout') {
      if (secret) return json({ error: 'This payment needs to be completed in the payment window.' }, 400);
      if (!orderId) return json({ error: 'Payment confirmation was incomplete.' }, 400);
      const admin = getAdmin();
      const { data: order } = await admin
        .from('slot_orders')
        .select('id, user_id, provider, status')
        .eq('id', orderId)
        .maybeSingle();
      if (!order || order.user_id !== user.id || order.provider !== 'checkout') {
        return json({ error: 'That order was not found.' }, 404);
      }
      const { data, error } = await admin.rpc('fulfill_slot_order', {
        p_order_id: orderId,
        p_payment_id: 'checkout',
      });
      if (error || !data) {
        console.error('[slot-fulfill]', error?.message);
        return json({ error: 'Payment was received, but the slots could not be added. Contact us with your payment reference.' }, 500);
      }
      return json(data);
    }

    if (!secret) return json({ error: 'Checkout could not be confirmed. Please try again.' }, 500);
    const razorpayOrderId = String(body.razorpayOrderId || '');
    const razorpayPaymentId = String(body.razorpayPaymentId || '');
    const razorpaySignature = String(body.razorpaySignature || '');
    if (!orderId || !razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      return json({ error: 'Payment confirmation was incomplete.' }, 400);
    }

    const ok = await signatureMatches(razorpayOrderId, razorpayPaymentId, razorpaySignature, secret);
    if (!ok) return json({ error: 'Payment could not be verified.' }, 400);

    const admin = getAdmin();
    const { data: order } = await admin
      .from('slot_orders')
      .select('id, user_id, provider_order_id, status')
      .eq('id', orderId)
      .maybeSingle();
    if (!order || order.user_id !== user.id) return json({ error: 'That order was not found.' }, 404);
    if (order.provider_order_id && order.provider_order_id !== razorpayOrderId) {
      return json({ error: 'Payment could not be verified.' }, 400);
    }

    const { data, error } = await admin.rpc('fulfill_slot_order', {
      p_order_id: orderId,
      p_payment_id: razorpayPaymentId,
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
