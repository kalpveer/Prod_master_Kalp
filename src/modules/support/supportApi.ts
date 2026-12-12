import { getSupabase } from '../../lib/supabase';

export type SupportTool = 'idea' | 'grants' | 'account';
export type SupportStatus = 'open' | 'waiting' | 'closed';

export interface SupportThread {
  id: string;
  user_id?: string;
  tool: SupportTool;
  subject: string;
  status: SupportStatus;
  last_message_at: string;
  last_preview: string;
  unread_user?: boolean;
  unread_staff?: boolean;
  created_at: string;
  closed_at?: string | null;
  email?: string | null;
  username?: string | null;
  phone?: string | null;
}

export interface SupportMessage {
  id: string;
  author_id: string;
  from_staff: boolean;
  body: string;
  created_at: string;
}

function fail(error: { message?: string } | null, fallback: string) {
  const raw = error?.message || fallback;
  return raw.replace(/^.*ERROR:\s*/i, '').split('\n')[0] || fallback;
}

function rows<T>(data: unknown): T[] {
  return Array.isArray(data) ? (data as T[]) : [];
}

export async function listMyThreads() {
  const { data, error } = await getSupabase().rpc('support_my_threads');
  if (error) throw new Error(fail(error, 'Could not load your conversations.'));
  return rows<SupportThread>(data);
}

export async function unreadSupportCount() {
  const { data, error } = await getSupabase().rpc('support_unread_count');
  if (error) return 0;
  return Number(data || 0);
}

export async function loadMessages(threadId: string) {
  const { data, error } = await getSupabase().rpc('support_thread_messages', { p_thread_id: threadId });
  if (error) throw new Error(fail(error, 'Could not load this conversation.'));
  return rows<SupportMessage>(data);
}

export async function startThread(tool: SupportTool, body: string) {
  const { data, error } = await getSupabase().rpc('support_start_thread', { p_tool: tool, p_body: body });
  if (error) throw new Error(fail(error, 'Could not start that conversation.'));
  const id = data && typeof data === 'object' ? String((data as { id?: string }).id || '') : '';
  if (!id) throw new Error('Could not start that conversation.');
  return id;
}

export async function sendSupportMessage(threadId: string, body: string) {
  const { error } = await getSupabase().rpc('support_send_message', { p_thread_id: threadId, p_body: body });
  if (error) throw new Error(fail(error, 'Could not send that message.'));
}

export async function listStaffThreads(query: string, status: string, userId?: string | null) {
  const { data, error } = await getSupabase().rpc('admin_support_list', {
    p_query: query,
    p_status: status,
    p_user_id: userId || null,
  });
  if (error) throw new Error(fail(error, 'Could not load support.'));
  return rows<SupportThread>(data);
}

export async function setThreadStatus(threadId: string, status: SupportStatus) {
  const { error } = await getSupabase().rpc('admin_support_set_status', { p_thread_id: threadId, p_status: status });
  if (error) throw new Error(fail(error, 'Could not update that conversation.'));
}

export function toolLabel(tool: SupportTool) {
  if (tool === 'idea') return 'Validate';
  if (tool === 'grants') return 'Grants';
  return 'Account';
}

export function statusLabel(status: SupportStatus) {
  if (status === 'waiting') return 'Waiting on them';
  if (status === 'closed') return 'Closed';
  return 'Needs a reply';
}

export function formatWhen(iso: string) {
  const at = new Date(iso).getTime();
  if (!Number.isFinite(at)) return '—';
  const delta = Date.now() - at;
  if (delta < 45_000) return 'Now';
  if (delta < 3_600_000) return `${Math.max(1, Math.round(delta / 60_000))}m`;
  if (delta < 86_400_000) return `${Math.max(1, Math.round(delta / 3_600_000))}h`;
  if (delta < 6 * 86_400_000) return `${Math.max(1, Math.round(delta / 86_400_000))}d`;
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

export function formatStamp(iso: string) {
  return new Date(iso).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function deletesOn(closedAt?: string | null) {
  if (!closedAt) return 'Conversations are deleted 7 days after they are closed.';
  const from = new Date(closedAt).getTime();
  if (!Number.isFinite(from)) return 'Conversations are deleted 7 days after they are closed.';
  const when = new Date(from + 7 * 86_400_000).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
  });
  return `This conversation is deleted 7 days after closing, on ${when}.`;
}

export function initials(name: string) {
  const parts = name.replace(/^@/, '').split(/[\s._-]+/).filter(Boolean);
  const first = parts[0]?.[0] || 'P';
  const second = parts.length > 1 ? parts[1][0] : parts[0]?.[1] || '';
  return (first + second).toUpperCase();
}
