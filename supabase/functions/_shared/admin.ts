import { createClient, type SupabaseClient, type User } from 'npm:@supabase/supabase-js@2';

export class ConfigError extends Error {}

export function getAdmin(): SupabaseClient {
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) throw new ConfigError('Supabase is not configured on the server.');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export async function accountFlags(admin: SupabaseClient, userId: string) {
  const { data, error } = await admin.from('profiles').select('banned, god_mode, role').eq('id', userId).maybeSingle();
  if (error || !data) return { banned: false, god: false, staff: false };
  const banned = Boolean(data.banned);
  return { banned, god: Boolean(data.god_mode), staff: data.role === 'admin' && !banned };
}

export async function siteBlocksUsers(admin: SupabaseClient) {
  const { data } = await admin.from('site_settings').select('maintenance').eq('id', 1).maybeSingle();
  return Boolean(data?.maintenance);
}

export async function requireUser(req: Request): Promise<User | null> {
  const header = req.headers.get('Authorization') || '';
  const token = header.replace(/^Bearer\s+/i, '').trim();
  if (!token) return null;
  const { data, error } = await getAdmin().auth.getUser(token);
  return error || !data.user ? null : data.user;
}

const INCLUDED_SLOTS = 3;

function quotaFrom(row: { used?: number; free_limit?: number; extra_slots?: number }, running = 0) {
  const free = Number(row.free_limit) || INCLUDED_SLOTS;
  const extra = Number(row.extra_slots) || 0;
  return { used: (Number(row.used) || 0) + running, limit: free + extra };
}

export async function readQuota(admin: SupabaseClient, userId: string, module: 'idea' | 'grants') {
  const flags = await accountFlags(admin, userId);
  const quota = await readQuotaRow(admin, userId, module);
  if (flags.god) return { used: quota.used, limit: quota.used + 1_000_000 };
  return quota;
}

async function readQuotaRow(admin: SupabaseClient, userId: string, module: 'idea' | 'grants') {
  const { data, error } = await admin
    .from('account_quotas')
    .select('used, free_limit, extra_slots')
    .eq('user_id', userId)
    .eq('module', module)
    .maybeSingle();

  if (!error && data) {
    const running = module === 'idea' ? await runningIdeas(admin, userId) : 0;
    return quotaFrom(data, running);
  }

  if (!error && !data) {
    const { error: seedError } = await admin.rpc('ensure_account_quotas', { p_user_id: userId });
    if (!seedError) {
      const again = await admin
        .from('account_quotas')
        .select('used, free_limit, extra_slots')
        .eq('user_id', userId)
        .eq('module', module)
        .maybeSingle();
      if (!again.error && again.data) {
        const running = module === 'idea' ? await runningIdeas(admin, userId) : 0;
        return quotaFrom(again.data, running);
      }
    }
  }

  if (module === 'idea') {
    const { data: authUser } = await admin.auth.admin.getUserById(userId);
    const { count } = await admin
      .from('idea_reports')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('status', 'done');
    const stored = Number(authUser.user?.app_metadata?.idea_validations_used ?? 0);
    return { used: Math.max(Number.isFinite(stored) ? stored : 0, count ?? 0), limit: INCLUDED_SLOTS };
  }

  return { used: 0, limit: INCLUDED_SLOTS };
}

async function runningIdeas(admin: SupabaseClient, userId: string) {
  const { count } = await admin
    .from('idea_reports')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('status', 'running');
  return count ?? 0;
}

export function isQuotaError(error: { message?: string; code?: string } | null | undefined) {
  const text = `${error?.code || ''} ${error?.message || ''}`;
  return text.includes('IDEA_QUOTA_EXCEEDED') || text.includes('GRANT_QUOTA_EXCEEDED');
}
