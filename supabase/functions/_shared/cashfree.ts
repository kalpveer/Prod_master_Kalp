export const CF_API_VERSION = '2025-01-01';

export type CashfreeEnv = 'sandbox' | 'production';

export interface CashfreeOrder {
  order_id?: string;
  order_status?: string;
  order_amount?: number;
  order_currency?: string;
  payment_session_id?: string;
  message?: string;
  code?: string;
}

export interface CashfreePayment {
  cf_payment_id?: string | number;
  payment_status?: string;
}

export function cashfreeEnv(): CashfreeEnv {
  const raw = (Deno.env.get('CASHFREE_ENV') || 'sandbox').trim().toLowerCase();
  return raw === 'production' ? 'production' : 'sandbox';
}

export function cashfreeBase() {
  return cashfreeEnv() === 'production'
    ? 'https://api.cashfree.com/pg'
    : 'https://sandbox.cashfree.com/pg';
}

export function cashfreeCreds() {
  const appId = (Deno.env.get('CASHFREE_APP_ID') || Deno.env.get('CASHFREE_CLIENT_ID') || '').trim();
  const secret = (Deno.env.get('CASHFREE_SECRET_KEY') || Deno.env.get('CASHFREE_CLIENT_SECRET') || '').trim();
  return { appId, secret };
}

/** Sandbox keys must not take live payments. Live keys must not run in sandbox. */
export function cashfreeKeysError() {
  const env = cashfreeEnv();
  const { appId, secret } = cashfreeCreds();
  if (!appId || !secret) return 'Checkout is not configured yet.';
  const test = /^TEST/i.test(appId) || /_test_/i.test(secret);
  const live = /^PROD/i.test(appId) || /_prod_/i.test(secret);
  if (env === 'production' && test) return 'Live checkout needs production Cashfree keys, not sandbox keys.';
  if (env === 'sandbox' && live) return 'Sandbox checkout is using live Cashfree keys. Switch CASHFREE_ENV to production.';
  return '';
}

export function cashfreeHeaders(appId: string, secret: string, extra?: Record<string, string>) {
  return {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    'x-api-version': CF_API_VERSION,
    'x-client-id': appId,
    'x-client-secret': secret,
    ...extra,
  };
}

export function rupeesFromPaise(amountPaise: number) {
  return Math.round(amountPaise) / 100;
}

export function paiseFromRupees(amount: number) {
  return Math.round(Number(amount) * 100);
}

export function cashfreePhone(raw?: string | null) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (/^91\d{10}$/.test(digits)) return digits.slice(2);
  if (/^\d{10}$/.test(digits)) return digits;
  if (digits.length >= 8 && digits.length <= 15) return digits;
  return '';
}

export function safeOrigin(raw?: string | null) {
  try {
    const url = new URL(String(raw || ''));
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    return url.origin;
  } catch {
    return '';
  }
}

export function isLocalOrigin(origin: string) {
  try {
    const host = new URL(origin).hostname;
    return host === 'localhost' || host === '127.0.0.1';
  } catch {
    return false;
  }
}

export function liveReturnUrl(origin: string, path: string, orderId: string) {
  if (!origin || isLocalOrigin(origin) || !origin.startsWith('https://')) return '';
  const joiner = path.includes('?') ? '&' : '?';
  return `${origin}${path}${joiner}slot_paid=${orderId}`;
}

async function readJson<T>(res: Response): Promise<T | null> {
  return await res.json().catch(() => null) as T | null;
}

export async function cashfreeCreateOrder(body: Record<string, unknown>, idempotencyKey: string) {
  const { appId, secret } = cashfreeCreds();
  const res = await fetch(`${cashfreeBase()}/orders`, {
    method: 'POST',
    headers: cashfreeHeaders(appId, secret, { 'x-idempotency-key': idempotencyKey }),
    body: JSON.stringify(body),
  });
  const data = await readJson<CashfreeOrder>(res);
  return { ok: res.ok, status: res.status, data };
}

export async function cashfreeGetOrder(orderId: string) {
  const { appId, secret } = cashfreeCreds();
  const res = await fetch(`${cashfreeBase()}/orders/${encodeURIComponent(orderId)}`, {
    headers: cashfreeHeaders(appId, secret),
  });
  const data = await readJson<CashfreeOrder>(res);
  return { ok: res.ok, status: res.status, data };
}

export async function cashfreeGetPayments(orderId: string) {
  const { appId, secret } = cashfreeCreds();
  const res = await fetch(`${cashfreeBase()}/orders/${encodeURIComponent(orderId)}/payments`, {
    headers: cashfreeHeaders(appId, secret),
  });
  const data = await readJson<CashfreePayment[] | { data?: CashfreePayment[] }>(res);
  const rows = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : [];
  return { ok: res.ok, status: res.status, data: rows };
}

export async function cashfreePaidPaymentId(orderId: string) {
  const payments = await cashfreeGetPayments(orderId);
  const paid = payments.data.find(row => String(row.payment_status || '').toUpperCase() === 'SUCCESS');
  const id = paid?.cf_payment_id;
  return id == null ? '' : String(id);
}

export async function verifyCashfreeWebhook(signature: string, timestamp: string, rawBody: string, secret: string) {
  if (!signature || !timestamp || !secret) return false;
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${timestamp}${rawBody}`));
  const bytes = new Uint8Array(mac);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  const expected = btoa(binary);
  if (expected.length !== signature.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i += 1) diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  return diff === 0;
}
