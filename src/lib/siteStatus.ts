import { getSupabase, isSupabaseConfigured } from './supabase';

export type BroadcastStyle = 'banner' | 'toast';

export interface SiteStatus {
  maintenance: boolean;
  broadcast: string;
  broadcastStyle: BroadcastStyle;
  updated_at: string | null;
}

export function emptySiteStatus(): SiteStatus {
  return { maintenance: false, broadcast: '', broadcastStyle: 'banner', updated_at: null };
}

function asStyle(value: unknown): BroadcastStyle {
  return value === 'toast' ? 'toast' : 'banner';
}

export function parseSiteStatus(data: unknown): SiteStatus {
  const raw = data && typeof data === 'object' ? data as Record<string, unknown> : {};
  return {
    maintenance: Boolean(raw.maintenance),
    broadcast: String(raw.broadcast || '').trim(),
    broadcastStyle: asStyle(raw.broadcast_style ?? raw.broadcastStyle),
    updated_at: raw.updated_at ? String(raw.updated_at) : null,
  };
}

export async function loadSiteStatus(): Promise<SiteStatus> {
  if (!isSupabaseConfigured) return emptySiteStatus();
  const { data, error } = await getSupabase().rpc('site_status');
  if (error) throw new Error(error.message || 'Could not load the site notice.');
  return parseSiteStatus(data);
}
