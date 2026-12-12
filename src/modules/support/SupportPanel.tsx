import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, LifeBuoy, Plus, Send, X } from 'lucide-react';
import { getSupabase } from '../../lib/supabase';
import type { VentureTool } from '../venture/landingGate';
import {
  deletesOn,
  formatStamp,
  formatWhen,
  listMyThreads,
  loadMessages,
  sendSupportMessage,
  startThread,
  toolLabel,
  unreadSupportCount,
  type SupportMessage,
  type SupportThread,
  type SupportTool,
} from './supportApi';
import { OPEN_SUPPORT } from './openSupport';

export default function SupportPanel({ tool }: { tool: VentureTool }) {
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [threads, setThreads] = useState<SupportThread[] | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [compose, setCompose] = useState(false);
  const [messages, setMessages] = useState<SupportMessage[] | null>(null);
  const [draft, setDraft] = useState('');
  const [topic, setTopic] = useState<SupportTool>(tool);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);

  const refreshUnread = useCallback(() => {
    void unreadSupportCount().then(setUnread).catch(() => setUnread(0));
  }, []);

  const refreshThreads = useCallback(async () => {
    const rows = await listMyThreads();
    setThreads(rows);
    setUnread(rows.filter(row => row.unread_user).length);
  }, []);

  useEffect(() => {
    refreshUnread();
    const onOpen = () => setOpen(true);
    window.addEventListener(OPEN_SUPPORT, onOpen);
    const tick = window.setInterval(refreshUnread, 20000);
    return () => {
      window.removeEventListener(OPEN_SUPPORT, onOpen);
      window.clearInterval(tick);
    };
  }, [refreshUnread]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (activeId || compose) {
        setActiveId(null);
        setCompose(false);
        return;
      }
      setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, activeId, compose]);

  useEffect(() => {
    if (!open) return;
    setError('');
    void refreshThreads().catch(e => setError((e as Error).message));
  }, [open, refreshThreads]);

  useEffect(() => {
    if (!open || !activeId) {
      setMessages(null);
      return;
    }
    let alive = true;
    const load = () => {
      void loadMessages(activeId)
        .then(rows => {
          if (!alive) return;
          setMessages(rows);
          void refreshThreads().catch(() => undefined);
        })
        .catch(e => {
          if (alive) setError((e as Error).message);
        });
    };
    load();
    const channel = getSupabase()
      .channel(`support-user-${activeId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'support_messages', filter: `thread_id=eq.${activeId}` },
        load,
      )
      .subscribe();
    const tick = window.setInterval(load, 12000);
    return () => {
      alive = false;
      window.clearInterval(tick);
      void getSupabase().removeChannel(channel);
    };
  }, [open, activeId, refreshThreads]);

  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages?.length, open]);

  useEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [draft, compose, activeId, open]);

  const send = async () => {
    const body = draft.trim();
    if (body.length < 2 || busy) return;
    setBusy(true);
    setError('');
    try {
      if (compose || !activeId) {
        const id = await startThread(topic, body);
        setDraft('');
        setCompose(false);
        setActiveId(id);
        await refreshThreads();
      } else {
        await sendSupportMessage(activeId, body);
        setDraft('');
        setMessages(await loadMessages(activeId));
        await refreshThreads();
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const backToInbox = () => {
    setActiveId(null);
    setCompose(false);
  };

  const startCompose = () => {
    setCompose(true);
    setActiveId(null);
    setTopic(tool);
  };

  const active = threads?.find(row => row.id === activeId) ?? null;
  const showingThread = Boolean(activeId) && !compose;
  const title = compose ? 'New message' : showingThread ? (active?.subject || 'Conversation') : 'Help';

  return (
    <>
      <button
        type="button"
        className={`vl-help-launch${open ? ' is-open' : ''}`}
        aria-label={unread ? `Help, ${unread} new replies` : 'Help'}
        aria-expanded={open}
        onClick={() => setOpen(value => !value)}
      >
        {open ? <X size={18} strokeWidth={2.1} /> : <LifeBuoy size={18} strokeWidth={2.1} />}
        <span>{open ? 'Close' : 'Help'}</span>
        {!open && unread > 0 && <em>{unread > 9 ? '9+' : unread}</em>}
      </button>

      {open && (
        <div className="vl-help" role="dialog" aria-labelledby="vl-help-title">
          <header className="vl-help__head">
            <div className="vl-help__title">
              {(compose || showingThread) ? (
                <button type="button" className="vl-help__icon" onClick={backToInbox} aria-label="Back to inbox">
                  <ArrowLeft size={16} />
                </button>
              ) : (
                <img src="/8.png" alt="" className="vl-help__mark" />
              )}
              <div>
                <h2 id="vl-help-title">{title}</h2>
                {showingThread && active && (
                  <p>{toolLabel(active.tool)} · {active.status === 'closed' ? 'Closed' : 'Open'}</p>
                )}
                {compose && <p>Productica reads this. Name the startup if it helps.</p>}
                {!compose && !showingThread && <p>Validate, Grants, or your account.</p>}
              </div>
            </div>
            <div className="vl-help__head-actions">
              {!compose && (
                <button type="button" className="vl-help__icon" onClick={startCompose} aria-label="New conversation">
                  <Plus size={16} />
                </button>
              )}
              <button type="button" className="vl-help__icon" onClick={() => setOpen(false)} aria-label="Close help">
                <X size={16} />
              </button>
            </div>
          </header>

          {error && <p className="vl-help__error" role="alert">{error}</p>}

          {compose ? (
            <div className="vl-help__compose">
              <p>What should we look at?</p>
              <div className="vl-help__topics" role="group" aria-label="Topic">
                {(['idea', 'grants', 'account'] as const).map(id => (
                  <button key={id} type="button" className={topic === id ? 'is-on' : ''} onClick={() => setTopic(id)}>
                    {toolLabel(id)}
                  </button>
                ))}
              </div>
            </div>
          ) : showingThread ? (
            <div className="vl-help__thread" ref={scroller} data-lenis-prevent>
              <div className="vl-help__grow" aria-hidden />
              {messages === null ? (
                <p className="vl-help__empty">Loading…</p>
              ) : messages.length === 0 ? (
                <p className="vl-help__empty">No messages yet.</p>
              ) : (
                messages.map(message => (
                  <article key={message.id} className={`vl-help-bubble${message.from_staff ? ' is-staff' : ' is-me'}`}>
                    <span>{message.from_staff ? 'Productica' : 'You'} · {formatStamp(message.created_at)}</span>
                    <p>{message.body}</p>
                  </article>
                ))
              )}
              {active?.status === 'closed' && (
                <div className="vl-help__note">
                  <p>This conversation is closed.</p>
                  <p>It cannot be reopened. {deletesOn(active.closed_at)}</p>
                </div>
              )}
            </div>
          ) : (
            <div className="vl-help__list" data-lenis-prevent>
              {threads === null ? (
                <p className="vl-help__empty">Loading…</p>
              ) : threads.length === 0 ? (
                <div className="vl-help__blank">
                  <p>Nothing from us yet. Write if a validation, a grant match, or your account is stuck.</p>
                  <button type="button" onClick={startCompose}>Write to Productica</button>
                </div>
              ) : (
                threads.map(thread => (
                  <button
                    key={thread.id}
                    type="button"
                    className={`vl-help__row${thread.unread_user ? ' is-unread' : ''}`}
                    onClick={() => { setActiveId(thread.id); setCompose(false); }}
                  >
                    <strong>{thread.subject}</strong>
                    <time dateTime={thread.last_message_at}>{formatWhen(thread.last_message_at)}</time>
                    <span>
                      {toolLabel(thread.tool)}
                      {thread.unread_user ? ' · New reply' : thread.status === 'closed' ? ' · Closed' : ''}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}

          {(compose || (showingThread && active?.status !== 'closed')) && (
            <form
              className="vl-help__send"
              onSubmit={event => {
                event.preventDefault();
                void send();
              }}
            >
              <textarea
                ref={field}
                rows={1}
                value={draft}
                onChange={e => setDraft(e.target.value)}
                onKeyDown={event => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault();
                    void send();
                  }
                }}
                placeholder={compose ? 'Write the first message…' : 'Reply…'}
                maxLength={4000}
                aria-label="Message"
                data-lenis-prevent
              />
              <button type="submit" disabled={busy || draft.trim().length < 2} aria-label="Send">
                <Send size={15} />
              </button>
            </form>
          )}
        </div>
      )}
    </>
  );
}
