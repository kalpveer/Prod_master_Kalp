import { getSupabase } from '../../lib/supabase';

export interface AdminAccount {
  id: string;
  email: string | null;
  username: string | null;
  phone: string | null;
  role: 'user' | 'admin';
  banned: boolean;
  god_mode: boolean;
  created_at: string;
  idea_used: number;
  idea_extra: number;
  idea_free: number;
  grants_used: number;
  grants_extra: number;
  grants_free: number;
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
