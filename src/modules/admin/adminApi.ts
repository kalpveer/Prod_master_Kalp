import { getSupabase } from '../../lib/supabase';
import { parseSiteStatus, type BroadcastStyle } from '../../lib/siteStatus';
import type { GrantMatch, VentureAnswers } from '../grants/catalog';

export { loadSiteStatus } from '../../lib/siteStatus';
export type { BroadcastStyle, SiteStatus } from '../../lib/siteStatus';

export interface AdminAccount {
  id: string;
  email: string | null;
  username: string | null;
  phone: string | null;
  role: 'user' | 'admin';
  banned: boolean;
  god_mode: boolean;
  created_at: string;
  last_sign_in_at?: string | null;
  email_confirmed_at?: string | null;
  idea_used: number;
  idea_extra: number;
  idea_free: number;
  grants_used: number;
  grants_extra: number;
  grants_free: number;
  idea_count?: number;
  grant_count?: number;
  paid_count?: number;
}

export interface AdminOverview {
  people: number;
  admins: number;
  banned: number;
  unlimited: number;
  validations: number;
  validations_done: number;
  grants: number;
  paid_orders: number;
  codes_active: number;
  support_open: number;
  support_unread: number;
  recent: AdminActivity[];
}

export interface AdminActivity {
  kind: 'idea' | 'grants';
  id: string;
  user_id: string;
  email: string | null;
  username: string | null;
  label: string;
  status: string;
  created_at: string;
}

export interface AdminIdeaReport {
  id: string;
  created_at: string;
  completed_at: string | null;
  status: string;
  startup_name: string | null;
  title: string | null;
  idea: string;
  audience: string;
  different: string;
  stage: string;
  revenue: string | null;
  verdict: string | null;
  iq: number | null;
  deck_name: string | null;
  error: string | null;
  share_id: string | null;
  markdown: string | null;
}

export interface AdminGrantRun {
  id: string;
  created_at: string;
  idea_report_id: string | null;
  venture: string;
  stage: string;
  sector: string;
  state: string;
  applicant: string;
  ready_count: number;
  matches: GrantMatch[];
  report: string;
  profile: VentureAnswers | null;
}

export interface AdminOrder {
  id: string;
  created_at: string;
  paid_at: string | null;
  module: string;
  pack_id: string;
  slots: number;
  amount_paise: number;
  currency: string;
  status: string;
  provider: string | null;
  provider_order_id: string | null;
  provider_payment_id: string | null;
  invoice_no?: string | null;
}

export interface AdminInvoice extends AdminOrder {
  user_id: string;
  email: string | null;
  username: string | null;
  phone: string | null;
}

export interface AdminRedemption {
  id: string;
  created_at: string;
  code: string;
  module: string;
  slots: number;
  note: string | null;
}

export interface AdminAccountRecord {
  account: AdminAccount;
  reports: AdminIdeaReport[];
  grants: AdminGrantRun[];
  orders: AdminOrder[];
  redemptions: AdminRedemption[];
}

export interface SlotCode {
  code: string;
  module: 'idea' | 'grants' | 'any';
  slots: number;
  max_redemptions: number;
  redeemed_count: number;
  active: boolean;
  expires_at: string | null;
  note: string | null;
  created_at: string;
}

function fail(error: { message?: string } | null, fallback: string) {
  const raw = error?.message || fallback;
  return raw.replace(/^.*ERROR:\s*/i, '').split('\n')[0] || fallback;
}

function rows<T>(data: unknown): T[] {
  return Array.isArray(data) ? (data as T[]) : [];
}

export async function amIAdmin() {
  const { data, error } = await getSupabase().rpc('is_admin');
  if (error) throw new Error(fail(error, 'Admin access is not set up yet. Run the admin SQL, then refresh.'));
  return Boolean(data);
}

export async function listAccounts(query: string) {
  const { data, error } = await getSupabase().rpc('admin_list_accounts', { p_query: query });
  if (error) throw new Error(fail(error, 'Could not load accounts.'));
  return rows<AdminAccount>(data);
}

export async function loadOverview() {
  const { data, error } = await getSupabase().rpc('admin_overview');
  if (error) throw new Error(fail(error, 'Could not load the desk.'));
  const raw = (data && typeof data === 'object' ? data : {}) as Partial<AdminOverview>;
  return {
    people: Number(raw.people || 0),
    admins: Number(raw.admins || 0),
    banned: Number(raw.banned || 0),
    unlimited: Number(raw.unlimited || 0),
    validations: Number(raw.validations || 0),
    validations_done: Number(raw.validations_done || 0),
    grants: Number(raw.grants || 0),
    paid_orders: Number(raw.paid_orders || 0),
    codes_active: Number(raw.codes_active || 0),
    support_open: Number(raw.support_open || 0),
    support_unread: Number(raw.support_unread || 0),
    recent: rows<AdminActivity>(raw.recent),
  } satisfies AdminOverview;
}

export async function loadAccountRecord(userId: string) {
  const { data, error } = await getSupabase().rpc('admin_account_record', { p_user_id: userId });
  if (error) throw new Error(fail(error, 'Could not load that account.'));
  const raw = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  return {
    account: (raw.account || {}) as AdminAccount,
    reports: rows<AdminIdeaReport>(raw.reports),
    grants: rows<Record<string, unknown>>(raw.grants).map(unpackGrant),
    orders: rows<AdminOrder>(raw.orders),
    redemptions: rows<AdminRedemption>(raw.redemptions),
  } satisfies AdminAccountRecord;
}

export async function enableIdeaShare(reportId: string) {
  const { data, error } = await getSupabase().rpc('admin_enable_idea_share', { p_report_id: reportId });
  if (error || !data) throw new Error(fail(error, 'Could not create a public report link.'));
  return String(data);
}

function asProfile(value: unknown): VentureAnswers | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  const startupName = String(row.startupName || '');
  const idea = String(row.idea || '');
  if (!startupName && !idea) return null;
  return {
    startupName,
    idea,
    audience: String(row.audience || ''),
    different: String(row.different || ''),
  };
}

function unpackGrant(row: Record<string, unknown>): AdminGrantRun {
  const raw = row.matches;
  if (Array.isArray(raw)) {
    return { ...(row as unknown as AdminGrantRun), matches: raw as GrantMatch[], report: '', profile: null };
  }
  const packed = raw && typeof raw === 'object' ? raw as { items?: GrantMatch[]; report?: string; profile?: unknown } : {};
  return {
    ...(row as unknown as AdminGrantRun),
    matches: packed.items ?? [],
    report: packed.report ?? '',
    profile: asProfile(packed.profile),
  };
}

export async function setSlots(userId: string, module: 'idea' | 'grants', extra: number, used: number) {
  const { error } = await getSupabase().rpc('admin_set_slots', {
    p_user_id: userId,
    p_module: module,
    p_extra: extra,
    p_used: used,
  });
  if (error) throw new Error(fail(error, 'Could not update slots.'));
}

export async function setGodMode(userId: string, on: boolean) {
  const { error } = await getSupabase().rpc('admin_set_god_mode', { p_user_id: userId, p_on: on });
  if (error) throw new Error(fail(error, 'Could not change unlimited access.'));
}

export async function setRole(userId: string, role: 'user' | 'admin') {
  const { error } = await getSupabase().rpc('admin_set_role', { p_user_id: userId, p_role: role });
  if (error) throw new Error(fail(error, 'Could not change the role.'));
}

export async function setBanned(userId: string, banned: boolean) {
  const { error } = await getSupabase().rpc('admin_set_banned', { p_user_id: userId, p_banned: banned });
  if (error) throw new Error(fail(error, 'Could not update the ban.'));
}

export async function deleteAccount(userId: string) {
  const { error } = await getSupabase().rpc('admin_delete_account', { p_user_id: userId });
  if (error) throw new Error(fail(error, 'Could not delete that account.'));
}

export async function listCodes() {
  const { data, error } = await getSupabase().rpc('admin_list_codes');
  if (error) throw new Error(fail(error, 'Could not load codes.'));
  return rows<SlotCode>(data);
}

export async function saveCode(input: { code: string; module: SlotCode['module']; slots: number; max: number; active: boolean }) {
  const { error } = await getSupabase().rpc('admin_save_code', {
    p_code: input.code,
    p_module: input.module,
    p_slots: input.slots,
    p_max: input.max,
    p_active: input.active,
  });
  if (error) throw new Error(fail(error, 'Could not save that code.'));
}

export async function deleteCode(code: string) {
  const { error } = await getSupabase().rpc('admin_delete_code', { p_code: code });
  if (error) throw new Error(fail(error, 'Could not delete that code.'));
}

export async function listInvoices() {
  const { data, error } = await getSupabase().rpc('admin_list_invoices');
  if (error) throw new Error(fail(error, 'Could not load invoices.'));
  return rows<AdminInvoice>(data);
}

export async function saveSiteStatus(maintenance: boolean, broadcast: string, style: BroadcastStyle = 'banner') {
  const { data, error } = await getSupabase().rpc('admin_set_site_status', {
    p_maintenance: maintenance,
    p_broadcast: broadcast,
    p_style: style,
  });
  if (error) throw new Error(fail(error, 'Could not update the site notice.'));
  return parseSiteStatus(data);
}
