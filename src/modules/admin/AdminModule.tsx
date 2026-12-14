import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../auth/useAuth';
import ToolChrome from '../ToolChrome';
import { asPaidOrder, buyerFromAccount, downloadInvoice } from '../venture/invoice';
import { VentureTheme } from '../venture/theme';
import AdminAccount from './AdminAccount';
import AdminSupport from './AdminSupport';
import { OPS_DENY_URL } from './opsPath';
import {
  amIAdmin,
  deleteAccount,
  deleteCode,
  listAccounts,
  listCodes,
  listInvoices,
  loadOverview,
  loadSiteStatus,
  saveCode,
  saveSiteStatus,
  setBanned,
  setGodMode,
  setRole,
  setSlots,
  type AdminAccount as Account,
  type AdminActivity,
  type AdminInvoice,
  type AdminOverview,
  type BroadcastStyle,
  type SiteStatus,
  type SlotCode,
} from './adminApi';

interface SlotDraft {
  ideaExtra: string;
  ideaUsed: string;
  grantsExtra: string;
  grantsUsed: string;
}

type Pane = 'desk' | 'people' | 'codes' | 'support' | 'invoices';
type Filter = 'all' | 'staff' | 'suspended' | 'unlimited';

const emptyCode = { code: '', module: 'any' as SlotCode['module'], slots: '10', max: '1' };

function draftFrom(account: Account): SlotDraft {
  return {
    ideaExtra: String(account.idea_extra),
    ideaUsed: String(account.idea_used),
    grantsExtra: String(account.grants_extra),
    grantsUsed: String(account.grants_used),
  };
}

function whole(value: string) {
  if (!/^\d+$/.test(value.trim())) return null;
  return Number(value.trim());
}

function label(account: Account) {
  return account.username ? `@${account.username}` : account.email || 'No name';
}

function toolLeft(used: number, free: number, extra: number, unlimited: boolean) {
  if (unlimited) return '∞';
  return String(Math.max(0, free + extra - used));
}

function when(value: string) {
  return new Date(value).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function AdminModule() {
  const { user, displayName, signOut, loading } = useAuth();
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [pane, setPane] = useState<Pane>('desk');
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, SlotDraft>>({});
  const [codes, setCodes] = useState<SlotCode[] | null>(null);
  const [invoices, setInvoices] = useState<AdminInvoice[] | null>(null);
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [site, setSite] = useState<SiteStatus | null>(null);
  const [broadcastDraft, setBroadcastDraft] = useState('');
  const [broadcastStyle, setBroadcastStyle] = useState<BroadcastStyle>('banner');
  const [codeForm, setCodeForm] = useState(emptyCode);
  const [supportFocus, setSupportFocus] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  useEffect(() => {
    document.title = 'Foundry · Productica';
    const lenis = (window as unknown as { lenis?: { stop: () => void; start: () => void } }).lenis;
    lenis?.stop();
    return () => lenis?.start();
  }, []);

  const load = useCallback(async (search: string) => {
    const [people, saved, desk, notice, bills] = await Promise.all([
      listAccounts(search),
      listCodes(),
      loadOverview().catch(() => null),
      loadSiteStatus().catch(() => null),
      listInvoices().catch(() => null),
    ]);
    setAccounts(people);
    setCodes(saved);
    if (bills) setInvoices(bills);
    if (desk) setOverview(desk);
    if (notice) {
      setSite(notice);
      setBroadcastDraft(notice.broadcast);
      setBroadcastStyle(notice.broadcastStyle);
    }
    setDrafts({});
    setPicked(current => (current && people.some(person => person.id === current) ? current : people[0]?.id ?? null));
  }, []);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      setAllowed(false);
      window.location.replace(OPS_DENY_URL);
      return;
    }
    let alive = true;
    void amIAdmin()
      .then(async ok => {
        if (!alive) return;
        if (!ok) {
          setAllowed(false);
          window.location.replace(OPS_DENY_URL);
          return;
        }
        setAllowed(true);
        try {
          await load('');
        } catch (e) {
          if (alive) setError((e as Error).message);
        }
      })
      .catch(() => {
        if (!alive) return;
        setAllowed(false);
        window.location.replace(OPS_DENY_URL);
      });
    return () => {
      alive = false;
    };
  }, [load, loading, user?.id]);

  useEffect(() => {
    if (allowed !== true) return;
    const tick = window.setInterval(() => {
      void loadOverview().then(setOverview).catch(() => undefined);
      void loadSiteStatus().then(setSite).catch(() => undefined);
    }, 15000);
    return () => window.clearInterval(tick);
  }, [allowed]);

  const run = async (key: string, job: () => Promise<void>) => {
    setBusy(key);
    setError('');
    try {
      await job();
      await load(query);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  };

  const visible = useMemo(() => {
    const list = accounts ?? [];
    if (filter === 'staff') return list.filter(a => a.role === 'admin');
    if (filter === 'suspended') return list.filter(a => a.banned);
    if (filter === 'unlimited') return list.filter(a => a.god_mode);
    return list;
  }, [accounts, filter]);

  const selected = visible.find(account => account.id === picked) ?? visible[0] ?? null;

  const saveSlots = (account: Account) => {
    const draft = drafts[account.id] ?? draftFrom(account);
    const ideaExtra = whole(draft.ideaExtra);
    const ideaUsed = whole(draft.ideaUsed);
    const grantsExtra = whole(draft.grantsExtra);
    const grantsUsed = whole(draft.grantsUsed);
    if (ideaExtra === null || ideaUsed === null || grantsExtra === null || grantsUsed === null) {
      setError('Slot numbers have to be whole numbers, zero or more.');
      return;
    }
    void run(`slots:${account.id}`, async () => {
      await setSlots(account.id, 'idea', ideaExtra, ideaUsed);
      await setSlots(account.id, 'grants', grantsExtra, grantsUsed);
    });
  };

  const openPerson = (id: string) => {
    setPicked(id);
    setPane('people');
  };

  const openSupport = (threadId?: string) => {
    setSupportFocus(threadId || null);
    setPane('support');
  };

  const leave = async () => {
    setAllowed(false);
    await signOut();
    window.location.replace(OPS_DENY_URL);
  };

  if (loading || !user || allowed !== true) {
    return (
      <VentureTheme>
        <div className="vl-admin">
          <p className="vl-admin__status">Checking access…</p>
        </div>
      </VentureTheme>
    );
  }

  return (
    <VentureTheme>
    <div className="vl-admin">
      <ToolChrome admin active="idea" account={displayName} onSignOut={() => void leave()} />
      <main className="vl-admin__workspace vl-desk">
        <div className="vl-admin__bar">
          <div>
            <p className="vl-desk-kicker">Foundry</p>
            <div className="vl-admin__tabs" role="tablist" aria-label="Foundry">
              <button type="button" role="tab" aria-selected={pane === 'desk'} className={pane === 'desk' ? 'is-on' : ''} onClick={() => setPane('desk')}>
                Desk
              </button>
              <button type="button" role="tab" aria-selected={pane === 'people'} className={pane === 'people' ? 'is-on' : ''} onClick={() => setPane('people')}>
                People{accounts ? ` ${accounts.length}` : ''}
              </button>
              <button type="button" role="tab" aria-selected={pane === 'support'} className={pane === 'support' ? 'is-on' : ''} onClick={() => openSupport()}>
                Support{overview?.support_unread ? ` ${overview.support_unread}` : ''}
              </button>
              <button type="button" role="tab" aria-selected={pane === 'codes'} className={pane === 'codes' ? 'is-on' : ''} onClick={() => setPane('codes')}>
                Codes{codes ? ` ${codes.length}` : ''}
              </button>
              <button type="button" role="tab" aria-selected={pane === 'invoices'} className={pane === 'invoices' ? 'is-on' : ''} onClick={() => setPane('invoices')}>
                Invoices{invoices ? ` ${invoices.length}` : ''}
              </button>
            </div>
          </div>
          {error && <p className="vl-admin__error" role="alert">{error}</p>}
        </div>

        {pane === 'desk' && (
          <Overview
            overview={overview}
            site={site}
            broadcastDraft={broadcastDraft}
            broadcastStyle={broadcastStyle}
            busy={busy}
            onBroadcastDraft={setBroadcastDraft}
            onBroadcastStyle={setBroadcastStyle}
            onSaveSite={(maintenance, broadcast, style) => void run('site', async () => {
              const next = await saveSiteStatus(maintenance, broadcast, style);
              setSite(next);
              setBroadcastDraft(next.broadcast);
              setBroadcastStyle(next.broadcastStyle);
            })}
            onOpenPerson={openPerson}
            onOpenInvoices={() => setPane('invoices')}
            onOpenPeople={() => setPane('people')}
            onOpenSupport={() => openSupport()}
          />
        )}

        {pane === 'support' && (
          <AdminSupport
            onOpenPerson={openPerson}
            focusId={supportFocus}
            onInboxChange={() => { void loadOverview().then(setOverview).catch(() => undefined); }}
          />
        )}

        {pane === 'people' && (
          <div className="vl-admin__panes">
            <section className="vl-admin__list" aria-label="Accounts">
              <form
                className="vl-admin__search"
                onSubmit={event => {
                  event.preventDefault();
                  void run('search', async () => {});
                }}
              >
                <input
                  value={query}
                  onChange={event => setQuery(event.target.value)}
                  placeholder="Name, email, or phone"
                  aria-label="Search accounts"
                />
                <button type="submit" disabled={busy === 'search'}>Search</button>
              </form>
              <div className="vl-desk-filters">
                {([
                  ['all', 'All'],
                  ['staff', 'Staff'],
                  ['suspended', 'Suspended'],
                  ['unlimited', 'Unlimited'],
                ] as const).map(([id, name]) => (
                  <button key={id} type="button" className={filter === id ? 'is-on' : ''} onClick={() => setFilter(id)}>
                    {name}
                  </button>
                ))}
              </div>
              {accounts === null ? (
                <p className="vl-admin__empty">Loading accounts…</p>
              ) : visible.length === 0 ? (
                <p className="vl-admin__empty">No accounts match that search.</p>
              ) : (
                <ul data-lenis-prevent>
                  {visible.map(account => (
                    <li key={account.id}>
                      <button
                        type="button"
                        className={account.id === selected?.id ? 'is-on' : ''}
                        onClick={() => setPicked(account.id)}
                      >
                        <strong>{label(account)}</strong>
                        <span>
                          {account.email || 'No email'}
                          {account.role === 'admin' ? ' · Staff' : ''}
                          {account.god_mode ? ' · Unlimited' : ''}
                          {account.banned ? ' · Suspended' : ''}
                        </span>
                        <em>
                          V {toolLeft(account.idea_used, account.idea_free, account.idea_extra, account.god_mode)}
                          {' · '}
                          G {toolLeft(account.grants_used, account.grants_free, account.grants_extra, account.god_mode)}
                          {typeof account.idea_count === 'number' ? ` · ${account.idea_count} reports` : ''}
                        </em>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="vl-admin__detail" aria-label="Selected account" data-lenis-prevent>
              {selected ? (
                <AdminAccount
                  key={selected.id}
                  account={selected}
                  invoices={(invoices ?? []).filter(row => row.user_id === selected.id)}
                  draft={drafts[selected.id] ?? draftFrom(selected)}
                  mine={selected.id === user?.id}
                  busy={busy}
                  onDraft={next => setDrafts(current => ({ ...current, [selected.id]: { ...(current[selected.id] ?? draftFrom(selected)), ...next } }))}
                  onSave={() => saveSlots(selected)}
                  onGod={() => void run(`god:${selected.id}`, () => setGodMode(selected.id, !selected.god_mode))}
                  onRole={() => void run(`role:${selected.id}`, () => setRole(selected.id, selected.role === 'admin' ? 'user' : 'admin'))}
                  onBan={() => void run(`ban:${selected.id}`, () => setBanned(selected.id, !selected.banned))}
                  onDelete={() => {
                    const name = selected.email || selected.username || 'this account';
                    if (!window.confirm(`Delete ${name}? Their reports, matches, and slots go with them.`)) return;
                    void run(`del:${selected.id}`, () => deleteAccount(selected.id));
                  }}
                  onOpenSupport={openSupport}
                />
              ) : (
                <p className="vl-admin__empty">Pick an account.</p>
              )}
            </section>
          </div>
        )}

        {pane === 'invoices' && (
          <InvoiceDesk
            invoices={invoices}
            onOpenPerson={openPerson}
          />
        )}

        {pane === 'codes' && (
          <section className="vl-admin__codes" aria-label="Codes">
            <form
              className="vl-admin__code-form"
              onSubmit={event => {
                event.preventDefault();
                const slots = whole(codeForm.slots);
                const max = whole(codeForm.max);
                if (!codeForm.code.trim() || slots === null || slots < 1 || max === null || max < 1) {
                  setError('A code needs at least 4 letters or numbers, and slots and uses of 1 or more.');
                  return;
                }
                void run('code', async () => {
                  await saveCode({ code: codeForm.code, module: codeForm.module, slots, max, active: true });
                  setCodeForm(emptyCode);
                });
              }}
            >
              <input
                value={codeForm.code}
                onChange={event => setCodeForm(current => ({ ...current, code: event.target.value }))}
                placeholder="Code"
                aria-label="Code"
              />
              <select
                value={codeForm.module}
                aria-label="Where the code works"
                onChange={event => setCodeForm(current => ({ ...current, module: event.target.value as SlotCode['module'] }))}
              >
                <option value="any">Either tool</option>
                <option value="idea">Validate only</option>
                <option value="grants">Grants only</option>
              </select>
              <input
                value={codeForm.slots}
                onChange={event => setCodeForm(current => ({ ...current, slots: event.target.value }))}
                inputMode="numeric"
                aria-label="Slots this code adds"
              />
              <input
                value={codeForm.max}
                onChange={event => setCodeForm(current => ({ ...current, max: event.target.value }))}
                inputMode="numeric"
                aria-label="How many accounts can use it"
              />
              <button type="submit" disabled={busy === 'code'}>Add</button>
            </form>
            <p className="vl-admin__hint">Deleting a code does not take back slots already granted.</p>
            {codes === null ? (
              <p className="vl-admin__empty">Loading codes…</p>
            ) : codes.length === 0 ? (
              <p className="vl-admin__empty">No codes yet.</p>
            ) : (
              <ul className="vl-admin__code-list" data-lenis-prevent>
                {codes.map(code => (
                  <li key={code.code}>
                    <strong>{code.code}</strong>
                    <span>
                      {code.slots} slots · {code.module === 'any' ? 'either tool' : code.module === 'idea' ? 'Validate' : 'Grants'} · {code.redeemed_count}/{code.max_redemptions} used
                      {!code.active ? ' · off' : ''}
                    </span>
                    <button
                      type="button"
                      disabled={Boolean(busy)}
                      onClick={() => {
                        if (!window.confirm(`Delete ${code.code}?`)) return;
                        void run(`code:${code.code}`, () => deleteCode(code.code));
                      }}
                    >
                      Delete
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </main>
    </div>
    </VentureTheme>
  );
}

function Overview({
  overview,
  site,
  broadcastDraft,
  broadcastStyle,
  busy,
  onBroadcastDraft,
  onBroadcastStyle,
  onSaveSite,
  onOpenPerson,
  onOpenPeople,
  onOpenInvoices,
  onOpenSupport,
}: {
  overview: AdminOverview | null;
  site: SiteStatus | null;
  broadcastDraft: string;
  broadcastStyle: BroadcastStyle;
  busy: string;
  onBroadcastDraft: (value: string) => void;
  onBroadcastStyle: (value: BroadcastStyle) => void;
  onSaveSite: (maintenance: boolean, broadcast: string, style: BroadcastStyle) => void;
  onOpenPerson: (id: string) => void;
  onOpenPeople: () => void;
  onOpenInvoices: () => void;
  onOpenSupport: () => void;
}) {
  if (!overview) {
    return (
      <div className="vl-desk-board">
        <SiteOps
          site={site}
          broadcastDraft={broadcastDraft}
          broadcastStyle={broadcastStyle}
          busy={busy}
          onBroadcastDraft={onBroadcastDraft}
          onBroadcastStyle={onBroadcastStyle}
          onSaveSite={onSaveSite}
        />
        <p className="vl-admin__empty">
          Desk numbers need the Foundry SQL. Run <code>supabase/migrations/0011_admin_foundry.sql</code> in the Supabase editor, then refresh.
        </p>
      </div>
    );
  }

  const cards: { label: string; value: number; note: string; onClick?: () => void }[] = [
    { label: 'People', value: overview.people, note: `${overview.admins} staff · ${overview.banned} suspended`, onClick: onOpenPeople },
    { label: 'Validations', value: overview.validations, note: `${overview.validations_done} finished` },
    { label: 'Grant matches', value: overview.grants, note: 'Saved shortlists' },
    { label: 'Paid orders', value: overview.paid_orders, note: `${overview.codes_active} live codes`, onClick: onOpenInvoices },
    { label: 'Support', value: overview.support_unread, note: `${overview.support_open} waiting on staff`, onClick: onOpenSupport },
  ];

  return (
    <div className="vl-desk-board">
      <ul className="vl-desk-stats">
        {cards.map(card => (
          <li key={card.label}>
            {card.onClick ? (
              <button type="button" onClick={card.onClick}>
                <span>{card.label}</span>
                <strong>{card.value}</strong>
                <em>{card.note}</em>
              </button>
            ) : (
              <div>
                <span>{card.label}</span>
                <strong>{card.value}</strong>
                <em>{card.note}</em>
              </div>
            )}
          </li>
        ))}
      </ul>
      <SiteOps
        site={site}
        broadcastDraft={broadcastDraft}
        broadcastStyle={broadcastStyle}
        busy={busy}
        onBroadcastDraft={onBroadcastDraft}
        onBroadcastStyle={onBroadcastStyle}
        onSaveSite={onSaveSite}
      />
      <section className="vl-desk-activity">
        <h2>Latest work</h2>
        {overview.recent.length === 0 ? (
          <p className="vl-admin__empty">Nothing has been run yet.</p>
        ) : (
          <ul data-lenis-prevent>
            {overview.recent.map((row: AdminActivity) => (
              <li key={`${row.kind}-${row.id}`}>
                <button type="button" onClick={() => onOpenPerson(row.user_id)}>
                  <strong>{row.label || (row.kind === 'idea' ? 'Validation' : 'Grant match')}</strong>
                  <span>
                    {row.kind === 'idea' ? 'Validation' : 'Grants'}
                    {row.status && row.status !== 'done' ? ` · ${row.status}` : ''}
                    {' · '}
                    {row.username ? `@${row.username}` : row.email || 'Unknown account'}
                  </span>
                  <em>{when(row.created_at)}</em>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function SiteOps({
  site,
  broadcastDraft,
  broadcastStyle,
  busy,
  onBroadcastDraft,
  onBroadcastStyle,
  onSaveSite,
}: {
  site: SiteStatus | null;
  broadcastDraft: string;
  broadcastStyle: BroadcastStyle;
  busy: string;
  onBroadcastDraft: (value: string) => void;
  onBroadcastStyle: (value: BroadcastStyle) => void;
  onSaveSite: (maintenance: boolean, broadcast: string, style: BroadcastStyle) => void;
}) {
  const locked = busy === 'site';
  const maintenance = Boolean(site?.maintenance);
  const live = broadcastDraft.trim();

  const toggle = () => {
    if (!site || locked) return;
    if (!maintenance && !window.confirm('Close Validate and Grants for everyone except staff? Foundry stays open.')) return;
    onSaveSite(!maintenance, site.broadcast, broadcastStyle);
  };

  const pickStyle = (next: BroadcastStyle) => {
    if (!site || locked || next === broadcastStyle) return;
    onBroadcastStyle(next);
    if (site.broadcast && live === site.broadcast) onSaveSite(maintenance, site.broadcast, next);
  };

  const posted = live === (site?.broadcast || '') && broadcastStyle === (site?.broadcastStyle || 'banner');

  return (
    <div className="vl-desk-ops">
      <section className={`vl-desk-ops__card${maintenance ? ' is-hot' : ''}`}>
        <h2>Maintenance</h2>
        <p>
          {maintenance
            ? 'Validate and Grants are closed for everyone except staff.'
            : 'Turn this on to close Validate and Grants. Foundry stays open.'}
        </p>
        <div className="vl-desk-filters">
          <button type="button" className={!maintenance ? 'is-on' : ''} disabled={!site || locked} onClick={() => maintenance && toggle()}>
            Off
          </button>
          <button type="button" className={maintenance ? 'is-on' : ''} disabled={!site || locked} onClick={() => !maintenance && toggle()}>
            On
          </button>
        </div>
      </section>
      <section className="vl-desk-ops__card">
        <h2>Broadcast</h2>
        <p>Banner stays at the top until they dismiss it. Toast pops up in the corner and fades after a few seconds.</p>
        <div className="vl-desk-filters">
          <button type="button" className={broadcastStyle === 'banner' ? 'is-on' : ''} disabled={!site || locked} onClick={() => pickStyle('banner')}>
            Banner
          </button>
          <button type="button" className={broadcastStyle === 'toast' ? 'is-on' : ''} disabled={!site || locked} onClick={() => pickStyle('toast')}>
            Toast
          </button>
        </div>
        <textarea
          id="vl-broadcast"
          value={broadcastDraft}
          maxLength={400}
          disabled={!site || locked}
          placeholder="A short note — downtime, a new feature, or anything people should see."
          onChange={event => onBroadcastDraft(event.target.value)}
        />
        <div className="vl-desk-ops__row">
          <button
            type="button"
            className="vl-admin__btn is-solid"
            disabled={!site || locked || !live || posted}
            onClick={() => onSaveSite(maintenance, live, broadcastStyle)}
          >
            Post
          </button>
          <button
            type="button"
            className="vl-admin__btn"
            disabled={!site || locked || !(site?.broadcast)}
            onClick={() => onSaveSite(maintenance, '', broadcastStyle)}
          >
            Take down
          </button>
          <em>{live.length}/400</em>
        </div>
        {!site && <p>Site controls need the latest Foundry SQL. Refresh after it has been applied.</p>}
      </section>
    </div>
  );
}

function InvoiceDesk({
  invoices,
  onOpenPerson,
}: {
  invoices: AdminInvoice[] | null;
  onOpenPerson: (id: string) => void;
}) {
  if (invoices === null) {
    return <p className="vl-admin__empty">Loading invoices…</p>;
  }
  if (invoices.length === 0) {
    return <p className="vl-admin__empty">No paid invoices yet.</p>;
  }
  return (
    <section className="vl-admin__codes" aria-label="Invoices">
      <p className="vl-admin__hint">Paid slot packs. Download is the same PDF the customer gets.</p>
      <div className="vl-invoices" data-lenis-prevent>
        <table className="vl-invoices__table">
          <thead>
            <tr>
              <th>Invoice</th>
              <th>Account</th>
              <th>Tool</th>
              <th>Slots</th>
              <th>Amount</th>
              <th>Paid</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {invoices.map(row => (
              <tr key={row.id}>
                <td><strong>{row.invoice_no || row.id.slice(0, 8)}</strong></td>
                <td>
                  <button type="button" className="vl-invoices__who" onClick={() => onOpenPerson(row.user_id)}>
                    {row.username ? `@${row.username}` : row.email || 'Unknown'}
                  </button>
                </td>
                <td>{row.module === 'grants' ? 'Grants' : 'Validate'}</td>
                <td>{row.slots}</td>
                <td>{rupees(row.amount_paise)}</td>
                <td>{when(row.paid_at || row.created_at)}</td>
                <td>
                  <button
                    type="button"
                    className="vl-admin__btn"
                    onClick={() => void downloadInvoice(asPaidOrder(row), buyerFromAccount(row))}
                  >
                    Download
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function rupees(paise: number) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(paise / 100);
}
