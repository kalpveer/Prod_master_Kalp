import { invokeFunction } from '../../lib/invokeFunction';
import { getSupabase } from '../../lib/supabase';

export type SlotModule = 'idea' | 'grants';

export interface AccountQuota {
  used: number;
  free: number;
  extra: number;
  limit: number;
  remaining: number;
  unlimited?: boolean;
}

export interface SlotPack {
  id: string;
  slots: number;
  amountPaise: number;
  label: string;
}

/** Shown if the catalog table is not reachable yet. Prices match migration 0006. */
export const FALLBACK_SLOT_PACKS: SlotPack[] = [
  { id: 'slot_1', slots: 1, amountPaise: 9900, label: '1 slot' },
  { id: 'slot_5', slots: 5, amountPaise: 39900, label: '5 slots' },
  { id: 'slot_10', slots: 10, amountPaise: 69900, label: '10 slots' },
];

export function formatInr(amountPaise: number) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amountPaise / 100);
}

function asQuota(row: { used?: number; free?: number; extra?: number; limit?: number; free_limit?: number; extra_slots?: number }): AccountQuota {
  const free = Number(row.free ?? row.free_limit) || 0;
  const extra = Number(row.extra ?? row.extra_slots) || 0;
  const used = Number(row.used) || 0;
  const limit = Number(row.limit) || free + extra;
  return { used, free, extra, limit, remaining: Math.max(0, limit - used) };
}

export const INCLUDED_SLOTS = 3;

/** Each tool has its own included slots. Grants are spent by every match. */
export async function readAccountQuota(module: SlotModule): Promise<AccountQuota> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('account_quotas')
    .select('used, free_limit, extra_slots')
    .eq('module', module)
    .maybeSingle();
  if (error || !data) throw new Error(error?.message || 'Could not check slots on this account.');

  let running = 0;
  if (module === 'idea') {
    const { count } = await supabase
      .from('idea_reports')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'running');
    running = count ?? 0;
  }
  const free = Number(data.free_limit) || INCLUDED_SLOTS;
  const extra = Number(data.extra_slots) || 0;
  const used = (Number(data.used) || 0) + running;
  const { data: profile } = await supabase.from('profiles').select('god_mode').maybeSingle();
  const unlimited = Boolean(profile?.god_mode);
  const limit = unlimited ? used + 1_000_000 : free + extra;
  return { used, free, extra, limit, remaining: Math.max(0, limit - used), unlimited };
}

export async function listSlotPacks(module: SlotModule): Promise<SlotPack[]> {
  const { data, error } = await getSupabase()
    .from('slot_packs')
    .select('id, module, slots, amount_paise, label, sort_order')
    .eq('active', true)
    .in('module', [module, 'any'])
    .order('sort_order', { ascending: true });
  if (error || !data?.length) return FALLBACK_SLOT_PACKS;

  const specific = new Map<number, SlotPack>();
  const shared = new Map<number, SlotPack>();
  for (const row of data) {
    const pack: SlotPack = {
      id: String(row.id),
      slots: Number(row.slots),
      amountPaise: Number(row.amount_paise),
      label: String(row.label || `${row.slots} slots`),
    };
    const bucket = row.module === module ? specific : shared;
    if (!bucket.has(pack.slots)) bucket.set(pack.slots, pack);
  }
  const merged = new Map<number, SlotPack>(shared);
  for (const [slots, pack] of specific) merged.set(slots, pack);
  return [...merged.values()].sort((a, b) => a.slots - b.slots);
}

export async function redeemSlotCode(module: SlotModule, code: string): Promise<AccountQuota & { added: number }> {
  const { data, error } = await getSupabase().rpc('redeem_slot_code', { p_code: code, p_module: module });
  if (error || !data) throw new Error(cleanRpcError(error?.message));
  const row = data as { added?: number; used?: number; free?: number; extra?: number; limit?: number };
  return { ...asQuota(row), added: Number(row.added) || 0 };
}

export interface CheckoutStart {
  ready: boolean;
  mode?: 'checkout' | 'razorpay';
  message?: string;
  orderId?: string;
  keyId?: string;
  razorpayOrderId?: string;
  amountPaise?: number;
  currency?: string;
  slots?: number;
  label?: string;
}

export const OPEN_SLOTS = 'venture-open-slots';
export const SLOTS_CHANGED = 'venture-slots-changed';

export function openSlotDialog() {
  window.dispatchEvent(new Event(OPEN_SLOTS));
}

export function notifySlotsChanged() {
  window.dispatchEvent(new Event(SLOTS_CHANGED));
}

interface RazorpaySuccess {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayCheckout {
  open: () => void;
}

export async function beginSlotPurchase(module: SlotModule, packId: string): Promise<CheckoutStart> {
  try {
    const start = await invokeFunction<CheckoutStart>('slot-checkout', { module, packId });
    if (start.ready && start.orderId) return start;
    if (start.message) throw new Error(start.message);
  } catch (error) {
    const message = (error as Error).message || '';
    if (!/not found|failed to send|function/i.test(message)) throw error;
  }

  const { data, error } = await getSupabase().rpc('start_slot_checkout', { p_module: module, p_pack_id: packId });
  if (error || !data) throw new Error(cleanRpcError(error?.message) || 'Checkout could not be opened. Please try again.');
  const start = data as CheckoutStart;
  if (!start.orderId) throw new Error('Checkout could not be opened. Please try again.');
  return start;
}

export async function finishRazorpayPurchase(start: CheckoutStart): Promise<void> {
  if (!start.keyId || !start.razorpayOrderId || !start.orderId) {
    throw new Error('Checkout could not be opened. Please try again.');
  }
  const payment = await openRazorpay({
    keyId: start.keyId,
    orderId: start.razorpayOrderId,
    amountPaise: start.amountPaise || 0,
    currency: start.currency || 'INR',
    description: start.label || 'VentureLab slots',
  });
  await invokeFunction('slot-fulfill', {
    orderId: start.orderId,
    razorpayOrderId: payment.razorpay_order_id,
    razorpayPaymentId: payment.razorpay_payment_id,
    razorpaySignature: payment.razorpay_signature,
  });
}

export async function confirmCheckoutPayment(orderId: string): Promise<void> {
  try {
    await invokeFunction('slot-fulfill', { orderId, mode: 'checkout' });
    return;
  } catch (error) {
    const message = (error as Error).message || '';
    if (!/not found|failed to send|function/i.test(message)) throw error;
  }
  const { error } = await getSupabase().rpc('complete_slot_checkout', { p_order_id: orderId });
  if (error) throw new Error(cleanRpcError(error.message));
}

function cleanRpcError(message?: string) {
  if (!message) return 'Could not redeem that code.';
  const line = message.split('\n')[0].replace(/^.*ERROR:\s*/i, '').trim();
  return line || 'Could not redeem that code.';
}

function openRazorpay(opts: { keyId: string; orderId: string; amountPaise: number; currency: string; description: string }) {
  return new Promise<RazorpaySuccess>((resolve, reject) => {
    const start = () => {
      const Razorpay = (window as unknown as { Razorpay?: new (options: Record<string, unknown>) => RazorpayCheckout }).Razorpay;
      if (!Razorpay) {
        reject(new Error('The payment window could not load. Try again.'));
        return;
      }
      const checkout = new Razorpay({
        key: opts.keyId,
        amount: opts.amountPaise,
        currency: opts.currency,
        name: 'Productica',
        description: opts.description,
        order_id: opts.orderId,
        theme: { color: '#161616' },
        handler: (response: RazorpaySuccess) => resolve(response),
        modal: { ondismiss: () => reject(new Error('Payment was closed before it finished.')) },
      });
      checkout.open();
    };

    if ((window as unknown as { Razorpay?: unknown }).Razorpay) {
      start();
      return;
    }
    const existing = document.querySelector('script[data-razorpay]');
    if (existing) {
      existing.addEventListener('load', start, { once: true });
      existing.addEventListener('error', () => reject(new Error('The payment window could not load.')), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.dataset.razorpay = '1';
    script.onload = start;
    script.onerror = () => reject(new Error('The payment window could not load.'));
    document.body.appendChild(script);
  });
}
