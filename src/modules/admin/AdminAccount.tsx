import { useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import { ArrowUpRight, Copy, Link2 } from 'lucide-react';
import {
  enableIdeaShare,
  loadAccountRecord,
  type AdminAccount,
  type AdminAccountRecord,
  type AdminGrantRun,
  type AdminIdeaReport,
  type AdminInvoice,
} from './adminApi';
import { listStaffThreads, statusLabel, toolLabel, type SupportThread } from '../support/supportApi';
import { isHttpUrl } from '../grants/linkify';
import { asPaidOrder, buyerFromAccount, downloadInvoice, invoiceNumber } from '../venture/invoice';

type Sheet = 'profile' | 'validations' | 'grants' | 'billing' | 'support';

interface SlotDraft {
  ideaExtra: string;
  ideaUsed: string;
  grantsExtra: string;
  grantsUsed: string;
}

interface Props {
  account: AdminAccount;
  draft: SlotDraft;
  mine: boolean;
  busy: string;
  onDraft: (next: Partial<SlotDraft>) => void;
  onSave: () => void;
  onGod: () => void;
  onRole: () => void;
  onBan: () => void;
  onDelete: () => void;
  onOpenSupport?: (threadId: string) => void;
  invoices?: AdminInvoice[];
}

function when(value?: string | null) {
  if (!value) return '—';
  return new Date(value).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function left(used: number, free: number, extra: number, unlimited: boolean) {
  if (unlimited) return 'Unlimited';
  return String(Math.max(0, free + extra - used));
}

function rupees(paise: number, currency: string) {
  return `${currency === 'INR' ? '₹' : `${currency} `}${(paise / 100).toLocaleString('en-IN')}`;
}

function shareUrl(token: string) {
  return `${window.location.origin}/share/${token}`;
}

async function copyText(value: string) {
  try {
    await navigator.clipboard.writeText(value);
  } catch {
    window.prompt('Copy this', value);
  }
}

export default function AdminAccount({
  account,
  draft,
  mine,
  busy,
  onDraft,
  onSave,
  onGod,
  onRole,
  onBan,
  onDelete,
  onOpenSupport,
  invoices = [],
}: Props) {
  const [sheet, setSheet] = useState<Sheet>('profile');
  const [record, setRecord] = useState<AdminAccountRecord | null>(null);
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(true);
  const [tickets, setTickets] = useState<SupportThread[] | null>(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setLoadError('');
    setRecord(null);
    setTickets(null);
    void Promise.all([
      loadAccountRecord(account.id),
      listStaffThreads('', 'all', account.id).catch(() => [] as SupportThread[]),
    ])
      .then(([next, rows]) => {
        if (!alive) return;
        setRecord(next);
        setTickets(rows);
      })
      .catch(e => {
        if (alive) setLoadError((e as Error).message);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [account.id]);

  const reports = record?.reports ?? [];
  const grants = record?.grants ?? [];
  const orders = record?.orders ?? [];
  const redemptions = record?.redemptions ?? [];
  const name = account.username ? `@${account.username}` : account.email || 'No name';

  return (
    <div className="vl-desk-file">
      <header className="vl-desk-file__head">
        <div>
          <h1>{name}</h1>
          <p>{[account.email, account.phone].filter(Boolean).join(' · ') || 'No contact details'}</p>
          <div className="vl-desk-pills">
            {account.role === 'admin' && <span className="is-staff">Staff</span>}
            {account.god_mode && <span>Unlimited</span>}
            {account.banned && <span className="is-warn">Suspended</span>}
            <span>Joined {when(account.created_at)}</span>
          </div>
        </div>
        <dl className="vl-desk-kpis">
          <div>
            <dt>Validate left</dt>
            <dd>{left(account.idea_used, account.idea_free, account.idea_extra, account.god_mode)}</dd>
          </div>
          <div>
            <dt>Grants left</dt>
            <dd>{left(account.grants_used, account.grants_free, account.grants_extra, account.god_mode)}</dd>
          </div>
          <div>
            <dt>Reports</dt>
            <dd>{account.idea_count ?? reports.length}</dd>
          </div>
          <div>
            <dt>Matches</dt>
            <dd>{account.grant_count ?? grants.length}</dd>
          </div>
        </dl>
      </header>

      <div className="vl-desk-sheets" role="tablist" aria-label="Account">
        {(['profile', 'validations', 'grants', 'billing', 'support'] as const).map(id => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={sheet === id}
            className={sheet === id ? 'is-on' : ''}
            onClick={() => setSheet(id)}
          >
            {id === 'profile' ? 'Account'
              : id === 'validations' ? `Validations ${reports.length || account.idea_count || ''}`
              : id === 'grants' ? `Grants ${grants.length || account.grant_count || ''}`
              : id === 'support' ? `Support ${tickets?.length ? tickets.length : ''}`
              : 'Billing'}
          </button>
        ))}
      </div>

      {sheet === 'profile' && (
        <section className="vl-desk-sheet">
          <dl className="vl-desk-meta">
            <div>
              <dt>Email</dt>
              <dd>
                {account.email || '—'}
                {account.email && (
                  <button type="button" className="vl-desk-icon" onClick={() => void copyText(account.email || '')} aria-label="Copy email">
                    <Copy size={13} />
                  </button>
                )}
              </dd>
            </div>
            <div>
              <dt>Username</dt>
              <dd>{account.username ? `@${account.username}` : '—'}</dd>
            </div>
            <div>
              <dt>Phone</dt>
              <dd>{account.phone || '—'}</dd>
            </div>
            <div>
              <dt>Account id</dt>
              <dd className="is-mono">
                {account.id}
                <button type="button" className="vl-desk-icon" onClick={() => void copyText(account.id)} aria-label="Copy account id">
                  <Copy size={13} />
                </button>
              </dd>
            </div>
            <div>
              <dt>Last sign-in</dt>
              <dd>{when(account.last_sign_in_at || record?.account.last_sign_in_at)}</dd>
            </div>
            <div>
              <dt>Email confirmed</dt>
              <dd>{record?.account.email_confirmed_at ? when(record.account.email_confirmed_at) : 'Not stored'}</dd>
            </div>
          </dl>

          <div className="vl-admin__slot-grid">
            <SlotFields
              title="Validate"
              used={draft.ideaUsed}
              extra={draft.ideaExtra}
              free={account.idea_free}
              onUsed={value => onDraft({ ideaUsed: value })}
              onExtra={value => onDraft({ ideaExtra: value })}
            />
            <SlotFields
              title="Grants"
              used={draft.grantsUsed}
              extra={draft.grantsExtra}
              free={account.grants_free}
              onUsed={value => onDraft({ grantsUsed: value })}
              onExtra={value => onDraft({ grantsExtra: value })}
            />
          </div>
          <div className="vl-admin__actions">
            <button type="button" className="vl-admin__btn is-solid" disabled={Boolean(busy)} onClick={onSave}>
              {busy === `slots:${account.id}` ? 'Saving…' : 'Save slots'}
            </button>
            <button type="button" className={`vl-admin__btn${account.god_mode ? ' is-on' : ''}`} disabled={Boolean(busy)} onClick={onGod}>
              {account.god_mode ? 'Unlimited on' : 'Unlimited'}
            </button>
            <button
              type="button"
              className={`vl-admin__btn${account.role === 'admin' ? ' is-on' : ''}`}
              disabled={Boolean(busy) || (mine && account.role === 'admin')}
              onClick={onRole}
            >
              {account.role === 'admin' ? 'Staff' : 'Make staff'}
            </button>
            <button type="button" className={`vl-admin__btn${account.banned ? ' is-danger' : ''}`} disabled={Boolean(busy) || mine} onClick={onBan}>
              {account.banned ? 'Suspended' : 'Suspend'}
            </button>
            <button type="button" className="vl-admin__btn is-danger" disabled={Boolean(busy) || mine} onClick={onDelete}>
              Delete
            </button>
          </div>
          {account.god_mode && <p className="vl-admin__hint">Unlimited ignores the slot numbers. They still record how many runs this account has used.</p>}
        </section>
      )}

      {sheet === 'validations' && (
        <section className="vl-desk-sheet">
          {loading ? <p className="vl-admin__empty">Loading validations…</p> : loadError ? <p className="vl-admin__error">{loadError}</p> : reports.length === 0 ? (
            <p className="vl-admin__empty">No validations on this account.</p>
          ) : reports.map(report => (
            <IdeaCard key={report.id} report={report} onShared={token => setRecord(current => current ? {
              ...current,
              reports: current.reports.map(row => row.id === report.id ? { ...row, share_id: token } : row),
            } : current)} />
          ))}
        </section>
      )}

      {sheet === 'grants' && (
        <section className="vl-desk-sheet">
          {loading ? <p className="vl-admin__empty">Loading grant matches…</p> : loadError ? <p className="vl-admin__error">{loadError}</p> : grants.length === 0 ? (
            <p className="vl-admin__empty">No grant matches on this account.</p>
          ) : grants.map(run => <GrantCard key={run.id} run={run} />)}
        </section>
      )}

      {sheet === 'support' && (
        <section className="vl-desk-sheet">
          {tickets === null ? (
            <p className="vl-admin__empty">Loading conversations…</p>
          ) : tickets.length === 0 ? (
            <p className="vl-admin__empty">No support conversations on this account.</p>
          ) : (
            <ul className="vl-desk-table">
              {tickets.map(thread => (
                <li key={thread.id}>
                  <strong>{statusLabel(thread.status)}</strong>
                  <span>{toolLabel(thread.tool)} · {thread.subject}</span>
                  {onOpenSupport ? (
                    <button type="button" className="vl-admin__btn" onClick={() => onOpenSupport(thread.id)}>
                      Open
                    </button>
                  ) : (
                    <em>{when(thread.last_message_at)}</em>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {sheet === 'billing' && (
        <section className="vl-desk-sheet">
          {loading ? <p className="vl-admin__empty">Loading billing…</p> : loadError ? <p className="vl-admin__error">{loadError}</p> : (
            <>
              <h2>Purchases</h2>
              {orders.length === 0 ? <p className="vl-admin__empty">No slot purchases.</p> : (
                <ul className="vl-desk-table vl-desk-table--invoice">
                  {orders.map(order => {
                    const bill = invoices.find(row => row.id === order.id);
                    const paid = order.status === 'paid';
                    return (
                      <li key={order.id}>
                        <strong>{paid ? (bill?.invoice_no || invoiceNumber(asPaidOrder({ ...order, invoice_no: bill?.invoice_no }))) : order.status}</strong>
                        <span>{order.module === 'idea' ? 'Validate' : 'Grants'} · {order.slots} slots · {rupees(order.amount_paise, order.currency)}</span>
                        <em>{when(order.paid_at || order.created_at)}</em>
                        {paid && (
                          <button
                            type="button"
                            className="vl-admin__btn"
                            onClick={() => void downloadInvoice(
                              asPaidOrder({ ...order, invoice_no: bill?.invoice_no || order.invoice_no }),
                              buyerFromAccount(account),
                            )}
                          >
                            Download
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
              <h2>Codes redeemed</h2>
              {redemptions.length === 0 ? <p className="vl-admin__empty">No codes redeemed.</p> : (
                <ul className="vl-desk-table">
                  {redemptions.map(row => (
                    <li key={row.id}>
                      <strong>{row.code}</strong>
                      <span>{row.slots} slots · {row.module === 'idea' ? 'Validate' : 'Grants'}{row.note ? ` · ${row.note}` : ''}</span>
                      <em>{when(row.created_at)}</em>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}

function IdeaCard({ report, onShared }: { report: AdminIdeaReport; onShared: (token: string) => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const publicUrl = report.share_id ? shareUrl(report.share_id) : '';
  const title = report.startup_name?.trim() || report.title || report.idea.slice(0, 72) || 'Untitled';

  const share = async () => {
    setBusy(true);
    setError('');
    try {
      const token = await enableIdeaShare(report.id);
      onShared(token);
      await copyText(shareUrl(token));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="vl-desk-card">
      <header>
        <div>
          <strong>{title}</strong>
          <span>
            {report.status}
            {report.verdict ? ` · ${report.verdict}` : ''}
            {report.iq != null ? ` · IQ ${Number(report.iq).toFixed(1)}` : ''}
            {report.stage ? ` · ${report.stage}` : ''}
          </span>
        </div>
        <em>{when(report.created_at)}</em>
      </header>
      <p>{report.idea}</p>
      {report.error && <p className="vl-admin__error">{report.error}</p>}
      <div className="vl-desk-card__actions">
        <button type="button" onClick={() => setOpen(v => !v)}>{open ? 'Hide details' : 'Show answers and report'}</button>
        {publicUrl ? (
          <>
            <a href={publicUrl} target="_blank" rel="noreferrer">
              Public report <ArrowUpRight size={13} />
            </a>
            <button type="button" onClick={() => void copyText(publicUrl)}>
              <Copy size={13} /> Copy link
            </button>
          </>
        ) : report.status === 'done' ? (
          <button type="button" disabled={busy} onClick={() => void share()}>
            <Link2 size={13} /> {busy ? 'Creating link…' : 'Create public link'}
          </button>
        ) : null}
      </div>
      {error && <p className="vl-admin__error">{error}</p>}
      {open && (
        <div className="vl-desk-card__body">
          <dl className="vl-desk-meta">
            <div><dt>Audience</dt><dd>{report.audience || '—'}</dd></div>
            <div><dt>Different</dt><dd>{report.different || '—'}</dd></div>
            <div><dt>Revenue</dt><dd>{report.revenue || '—'}</dd></div>
            <div><dt>Deck</dt><dd>{report.deck_name || 'None'}</dd></div>
            <div><dt>Report id</dt><dd className="is-mono">{report.id}</dd></div>
            {publicUrl && <div><dt>Public URL</dt><dd className="is-mono">{publicUrl}</dd></div>}
          </dl>
          {report.markdown && (
            <div className="vl-desk-md">
              <ReactMarkdown>{report.markdown}</ReactMarkdown>
            </div>
          )}
        </div>
      )}
    </article>
  );
}

function GrantCard({ run }: { run: AdminGrantRun }) {
  const [open, setOpen] = useState(false);
  const ready = run.matches.filter(m => m.status === 'ready');
  const later = run.matches.filter(m => m.status === 'later');
  return (
    <article className="vl-desk-card">
      <header>
        <div>
          <strong>{run.profile?.startupName || run.venture}</strong>
          <span>
            {run.sector} · {run.state} · {run.stage} · {run.applicant}
            {' · '}{run.ready_count} ready
          </span>
        </div>
        <em>{when(run.created_at)}</em>
      </header>
      {run.profile?.idea && <p>{run.profile.idea}</p>}
      <ul className="vl-desk-schemes">
        {ready.map((match, i) => (
          <li key={match.scheme.id || `ready-${i}`}>
            {isHttpUrl(match.scheme.href) ? (
              <a href={match.scheme.href} target="_blank" rel="noreferrer">{match.scheme.name}</a>
            ) : match.scheme.name}
            <span>Ready</span>
          </li>
        ))}
        {later.map((match, i) => (
          <li key={match.scheme.id || `later-${i}`} className="is-later">
            {match.scheme.name}
            <span>Later</span>
          </li>
        ))}
      </ul>
      {(run.report || run.profile) && (
        <div className="vl-desk-card__actions">
          <button type="button" onClick={() => setOpen(v => !v)}>{open ? 'Hide write-up' : 'Show write-up and answers'}</button>
        </div>
      )}
      {open && (
        <div className="vl-desk-card__body">
          {run.profile && (
            <dl className="vl-desk-meta">
              <div><dt>Audience</dt><dd>{run.profile.audience || '—'}</dd></div>
              <div><dt>Different</dt><dd>{run.profile.different || '—'}</dd></div>
              {run.idea_report_id && <div><dt>Linked validation</dt><dd className="is-mono">{run.idea_report_id}</dd></div>}
            </dl>
          )}
          {run.report && (
            <div className="vl-desk-md">
              <ReactMarkdown>{run.report}</ReactMarkdown>
            </div>
          )}
        </div>
      )}
    </article>
  );
}

function SlotFields({
  title,
  used,
  extra,
  free,
  onUsed,
  onExtra,
}: {
  title: string;
  used: string;
  extra: string;
  free: number;
  onUsed: (value: string) => void;
  onExtra: (value: string) => void;
}) {
  return (
    <div className="vl-admin__slots">
      <strong>{title}</strong>
      <label>
        Used
        <input value={used} inputMode="numeric" onChange={event => onUsed(event.target.value)} />
      </label>
      <label>
        Added
        <input value={extra} inputMode="numeric" onChange={event => onExtra(event.target.value)} />
      </label>
      <span>{free} included</span>
    </div>
  );
}
