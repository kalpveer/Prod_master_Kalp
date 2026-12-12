import { useCallback, useEffect, useRef, useState } from 'react';
import { getSupabase } from '../../lib/supabase';
import {
  deletesOn,
  formatStamp,
  formatWhen,
  initials,
  listStaffThreads,
  loadMessages,
  sendSupportMessage,
  setThreadStatus,
  statusLabel,
  toolLabel,
  type SupportMessage,
  type SupportStatus,
  type SupportThread,
} from '../support/supportApi';

interface Props {
  onOpenPerson: (userId: string) => void;
  onInboxChange?: () => void;
  focusId?: string | null;
  userId?: string | null;
}

export default function AdminSupport({ onOpenPerson, onInboxChange, focusId, userId }: Props) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | SupportStatus | 'unread'>('unread');
  const [threads, setThreads] = useState<SupportThread[] | null>(null);
  const [picked, setPicked] = useState<string | null>(focusId ?? null);
  const [messages, setMessages] = useState<SupportMessage[] | null>(null);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);

  const loadList = useCallback(async () => {
    const status = filter === 'unread' || filter === 'all' ? 'all' : filter;
    const rows = await listStaffThreads(query, status, userId);
    const next = filter === 'unread' ? rows.filter(row => row.unread_staff && row.status !== 'closed') : rows;
    setThreads(next);
    setPicked(current => {
      if (focusId && next.some(row => row.id === focusId)) return focusId;
      if (current && next.some(row => row.id === current)) return current;
      return next[0]?.id ?? null;
    });
  }, [filter, query, userId, focusId]);

  useEffect(() => {
    void loadList().catch(e => setError((e as Error).message));
  }, [loadList]);

  const selected = threads?.find(row => row.id === picked) ?? null;

  useEffect(() => {
    if (!picked) {
      setMessages(null);
      return;
    }
    let alive = true;
    const load = () => {
      void loadMessages(picked)
        .then(rows => {
          if (!alive) return;
          setMessages(rows);
        })
        .catch(e => {
          if (alive) setError((e as Error).message);
        });
    };
    load();
    const channel = getSupabase()
      .channel(`support-staff-${picked}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'support_messages', filter: `thread_id=eq.${picked}` },
        load,
      )
      .subscribe();
    const tick = window.setInterval(load, 10000);
    return () => {
      alive = false;
      window.clearInterval(tick);
      void getSupabase().removeChannel(channel);
    };
  }, [picked]);

  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages?.length, picked]);

  const reply = async () => {
    if (!picked || draft.trim().length < 2 || busy) return;
    setBusy(true);
    setError('');
    try {
      await sendSupportMessage(picked, draft.trim());
      setDraft('');
      setMessages(await loadMessages(picked));
      await loadList();
      onInboxChange?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const closeOrOpen = async (status: SupportStatus) => {
    if (!picked) return;
    setBusy(true);
    setError('');
    try {
      await setThreadStatus(picked, status);
      await loadList();
      onInboxChange?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const who = (thread: SupportThread) => thread.username ? `@${thread.username}` : thread.email || 'Unknown';

  return (
    <div className="vl-admin__panes is-inbox">
      <section className="vl-admin__list" aria-label="Support inbox">
        <form
          className="vl-admin__search"
          onSubmit={event => {
            event.preventDefault();
            void loadList().catch(e => setError((e as Error).message));
          }}
        >
          <input
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder="Search name, email, or subject"
            aria-label="Search support"
          />
          <button type="submit">Search</button>
        </form>
        <div className="vl-desk-filters is-scroll" role="tablist" aria-label="Inbox filter">
          {([
            ['unread', 'Needs you'],
            ['open', 'Open'],
            ['waiting', 'Waiting'],
            ['closed', 'Closed'],
            ['all', 'All'],
          ] as const).map(([id, name]) => (
            <button key={id} type="button" role="tab" aria-selected={filter === id} className={filter === id ? 'is-on' : ''} onClick={() => setFilter(id)}>
              {name}
            </button>
          ))}
        </div>
        {threads === null ? (
          <p className="vl-admin__empty">Loading conversations…</p>
        ) : threads.length === 0 ? (
          <p className="vl-admin__empty">Nothing in this view.</p>
        ) : (
          <ul data-lenis-prevent>
            {threads.map(thread => (
              <li key={thread.id}>
                <button
                  type="button"
                  className={`vl-inbox-item${thread.id === picked ? ' is-on' : ''}${thread.unread_staff ? ' is-unread' : ''}`}
                  onClick={() => setPicked(thread.id)}
                >
                  <b>{who(thread)}</b>
                  <time dateTime={thread.last_message_at}>{formatWhen(thread.last_message_at)}</time>
                  <strong>{thread.subject}</strong>
                  <span>
                    {toolLabel(thread.tool)} · {statusLabel(thread.status)}
                    {thread.unread_staff ? ' · New' : ''}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="vl-admin__detail vl-help-desk" aria-label="Conversation">
        {error && <p className="vl-admin__error" role="alert">{error}</p>}
        {!selected ? (
          <p className="vl-help-desk__blank">Choose a conversation.</p>
        ) : (
          <>
            <header className="vl-help-desk__head">
              <div className="vl-help-desk__who">
                <span className="vl-help-desk__avatar" aria-hidden>{initials(who(selected))}</span>
                <div>
                  <h1>{who(selected)}</h1>
                  <p>
                    {toolLabel(selected.tool)} · {statusLabel(selected.status)}
                    {selected.email ? ` · ${selected.email}` : ''}
                  </p>
                </div>
              </div>
              <div className="vl-admin__actions">
                <button type="button" className="vl-admin__btn" onClick={() => onOpenPerson(selected.user_id || '')}>
                  Open account
                </button>
                {selected.status !== 'closed' && (
                  <button type="button" className="vl-admin__btn" disabled={busy} onClick={() => void closeOrOpen('closed')}>
                    Close
                  </button>
                )}
              </div>
            </header>
            <div className="vl-help-desk__thread" ref={scroller} data-lenis-prevent>
              {messages === null ? (
                <p className="vl-admin__empty">Loading messages…</p>
              ) : messages.length === 0 ? (
                <p className="vl-admin__empty">No messages yet.</p>
              ) : (
                messages.map(message => (
                  <article key={message.id} className={`vl-help-bubble${message.from_staff ? ' is-me' : ' is-staff'}`}>
                    <span>{message.from_staff ? 'You' : who(selected)}</span>
                    <p>{message.body}</p>
                    <em>{formatStamp(message.created_at)}</em>
                  </article>
                ))
              )}
              {selected.status === 'closed' && (
                <div className="vl-help__note">
                  <p>This conversation is closed.</p>
                  <p>It cannot be reopened. {deletesOn(selected.closed_at)}</p>
                </div>
              )}
            </div>
            {selected.status !== 'closed' && (
            <form
              className="vl-help-desk__send"
              onSubmit={event => {
                event.preventDefault();
                void reply();
              }}
            >
              <textarea
                value={draft}
                onChange={event => setDraft(event.target.value)}
                rows={3}
                maxLength={4000}
                placeholder="Reply to this person…"
                data-lenis-prevent
                onKeyDown={event => {
                  if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                    event.preventDefault();
                    void reply();
                  }
                }}
              />
              <button type="submit" className="vl-admin__btn is-solid" disabled={busy || draft.trim().length < 2}>
                {busy ? 'Sending…' : 'Send reply'}
              </button>
            </form>
            )}
          </>
        )}
      </section>
    </div>
  );
}
