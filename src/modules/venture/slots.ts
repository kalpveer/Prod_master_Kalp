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
  mode?: 'cashfree';
  message?: string;
  orderId?: string;
  paymentSessionId?: string;
  cashfreeEnv?: 'sandbox' | 'production';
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

interface CashfreeCheckout {
  checkout: (opts: { paymentSessionId: string; redirectTarget?: string }) => Promise<{
    error?: { message?: string };
    paymentDetails?: unknown;
  }>;
}

export async function beginSlotPurchase(module: SlotModule, packId: string): Promise<CheckoutStart> {
  const host = window.location.hostname;
  if (host === 'localhost' || host === '127.0.0.1') {
    throw new Error('Live checkout works on productica.in. Redeem a code here, or pay on the live site.');
  }
  const start = await invokeFunction<CheckoutStart>('slot-checkout', {
    module,
    packId,
    origin: window.location.origin,
    returnPath: window.location.pathname || '/',
  });
  if (start.ready && start.orderId && start.paymentSessionId) return start;
  throw new Error(start.message || 'Checkout could not be opened. Please try again.');
}

export async function finishCashfreePurchase(start: CheckoutStart): Promise<void> {
  if (!start.orderId || !start.paymentSessionId) {
    throw new Error('Checkout could not be opened. Please try again.');
  }
  await openCashfree(start.paymentSessionId, start.cashfreeEnv || 'production');
  await confirmCashfreePayment(start.orderId);
}

export async function confirmCashfreePayment(orderId: string): Promise<void> {
  await invokeFunction('slot-fulfill', { orderId });
}

/** If Cashfree was paid but the browser closed before slots were added, credit them now. */
export interface PaidOrder {
  id: string;
  module: SlotModule;
  pack_id: string;
  slots: number;
  amount_paise: number;
  currency: string;
  paid_at: string | null;
  created_at: string;
  invoice_no: string | null;
  provider: string | null;
  provider_order_id: string | null;
  provider_payment_id: string | null;
}

export async function listPaidOrders(): Promise<PaidOrder[]> {
  const { data, error } = await getSupabase()
    .from('slot_orders')
    .select('id, module, pack_id, slots, amount_paise, currency, paid_at, created_at, invoice_no, provider, provider_order_id, provider_payment_id')
    .eq('status', 'paid')
    .order('paid_at', { ascending: false });
  if (error) throw new Error(error.message || 'Could not load payments.');
  return (data || []) as PaidOrder[];
}

export async function recoverPaidSlotOrders(): Promise<number> {
  const { data, error } = await getSupabase()
    .from('slot_orders')
    .select('id, slots, status, created_at')
    .eq('status', 'pending')
    .order('created_at', { ascending: false })
    .limit(8);
  if (error || !data?.length) return 0;
  let added = 0;
  for (const row of data) {
    try {
      await confirmCashfreePayment(row.id);
      added += Number(row.slots) || 0;
    } catch {
      // Still unpaid, or already handled elsewhere.
    }
  }
  return added;
}

function cleanRpcError(message?: string) {
  if (!message) return 'Could not redeem that code.';
  const line = message.split('\n')[0].replace(/^.*ERROR:\s*/i, '').trim();
  return line || 'Could not redeem that code.';
}

function loadCashfree(): Promise<(opts: { mode: 'sandbox' | 'production' }) => CashfreeCheckout> {
  const existing = (window as unknown as { Cashfree?: (opts: { mode: 'sandbox' | 'production' }) => CashfreeCheckout }).Cashfree;
  if (typeof existing === 'function') return Promise.resolve(existing);

  return new Promise((resolve, reject) => {
    const ready = () => {
      const Cashfree = (window as unknown as { Cashfree?: (opts: { mode: 'sandbox' | 'production' }) => CashfreeCheckout }).Cashfree;
      if (typeof Cashfree === 'function') resolve(Cashfree);
      else reject(new Error('The payment window could not load. Try again.'));
    };
    const found = document.querySelector('script[data-cashfree]');
    if (found) {
      found.addEventListener('load', ready, { once: true });
      found.addEventListener('error', () => reject(new Error('The payment window could not load.')), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://sdk.cashfree.com/js/v3/cashfree.js';
    script.async = true;
    script.dataset.cashfree = '1';
    script.onload = ready;
    script.onerror = () => reject(new Error('The payment window could not load.'));
    document.body.appendChild(script);
  });
}

async function openCashfree(paymentSessionId: string, mode: 'sandbox' | 'production') {
  const Cashfree = await loadCashfree();
  const checkout = await Promise.resolve(Cashfree({ mode }));
  const result = await checkout.checkout({
    paymentSessionId,
    redirectTarget: '_modal',
  });
  if (result?.error) {
    throw new Error(result.error.message || 'Payment was closed before it finished.');
  }
}
