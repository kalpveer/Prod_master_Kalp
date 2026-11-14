import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../auth/useAuth';
import ToolChrome from '../ToolChrome';
import {
  amIAdmin,
  deleteAccount,
  deleteCode,
  listAccounts,
  listCodes,
  saveCode,
  setBanned,
  setGodMode,
  setRole,
  setSlots,
  type AdminAccount,
  type SlotCode,
} from './adminApi';

interface SlotDraft {
  ideaExtra: string;
  ideaUsed: string;
  grantsExtra: string;
  grantsUsed: string;
}

type Pane = 'people' | 'codes';

const emptyCode = { code: '', module: 'any' as SlotCode['module'], slots: '10', max: '1' };

function draftFrom(account: AdminAccount): SlotDraft {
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

function label(account: AdminAccount) {
  return account.username ? `@${account.username}` : account.email || 'No name';
}

function toolLeft(used: number, free: number, extra: number, unlimited: boolean) {
  if (unlimited) return '∞';
  return String(Math.max(0, free + extra - used));
}

export default function AdminModule() {
  const { user, displayName, signOut } = useAuth();
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [setup, setSetup] = useState('');
  const [pane, setPane] = useState<Pane>('people');
  const [query, setQuery] = useState('');
  const [accounts, setAccounts] = useState<AdminAccount[] | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, SlotDraft>>({});
  const [codes, setCodes] = useState<SlotCode[] | null>(null);
  const [codeForm, setCodeForm] = useState(emptyCode);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  useEffect(() => {
    document.title = 'Admin · VentureLab';
    const lenis = (window as unknown as { lenis?: { stop: () => void; start: () => void } }).lenis;
    lenis?.stop();
    return () => lenis?.start();
  }, []);

  const load = useCallback(async (search: string) => {
    const [people, saved] = await Promise.all([listAccounts(search), listCodes()]);
    setAccounts(people);
    setCodes(saved);
    setDrafts({});
    setPicked(current => (current && people.some(person => person.id === current) ? current : people[0]?.id ?? null));
  }, []);

  useEffect(() => {
    let alive = true;
    void amIAdmin()
      .then(async ok => {
        if (!alive) return;
        setAllowed(ok);
        if (!ok) return;
        try {
          await load('');
        } catch (e) {
          if (alive) setError((e as Error).message);
        }
      })
      .catch(e => {
        if (!alive) return;
        setAllowed(false);
        setSetup((e as Error).message);
      });
    return () => {
      alive = false;
    };
  }, [load]);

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

  const selected = accounts?.find(account => account.id === picked) ?? null;

  const saveSlots = (account: AdminAccount) => {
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

  if (allowed === null) {
    return (
      <div className="vl-admin">
        <ToolChrome admin active="idea" account={displayName} onSignOut={() => void signOut()} />
        <p className="vl-admin__status">Checking admin access…</p>
      </div>
    );
  }

  if (!allowed) {
    return (
      <div className="vl-admin">
        <ToolChrome admin active="idea" account={displayName} onSignOut={() => void signOut()} />
        <main className="vl-admin__workspace">
          <h1>Admin</h1>
          <p className="vl-admin__lead">
            {setup || 'This page is only for accounts with the admin role. Ask someone who already has it, or set your role from the Supabase SQL editor.'}
          </p>
        </main>
      </div>
    );
  }

  return (
    <div className="vl-admin">
      <ToolChrome admin active="idea" account={displayName} onSignOut={() => void signOut()} />
      <main className="vl-admin__workspace">
        <div className="vl-admin__bar">
          <div className="vl-admin__tabs" role="tablist" aria-label="Admin">
            <button type="button" role="tab" aria-selected={pane === 'people'} className={pane === 'people' ? 'is-on' : ''} onClick={() => setPane('people')}>
              People{accounts ? ` ${accounts.length}` : ''}
            </button>
            <button type="button" role="tab" aria-selected={pane === 'codes'} className={pane === 'codes' ? 'is-on' : ''} onClick={() => setPane('codes')}>
              Codes{codes ? ` ${codes.length}` : ''}
            </button>
          </div>
          {error && <p className="vl-admin__error" role="alert">{error}</p>}
        </div>

        {pane === 'people' ? (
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
              {accounts === null ? (
                <p className="vl-admin__empty">Loading accounts…</p>
              ) : accounts.length === 0 ? (
                <p className="vl-admin__empty">No accounts match that search.</p>
              ) : (
                <ul data-lenis-prevent>
                  {accounts.map(account => (
                    <li key={account.id}>
                      <button
                        type="button"
                        className={account.id === selected?.id ? 'is-on' : ''}
                        onClick={() => setPicked(account.id)}
                      >
                        <strong>{label(account)}</strong>
                        <span>
                          {account.email || 'No email'}
                          {account.role === 'admin' ? ' · Admin' : ''}
                          {account.god_mode ? ' · Unlimited' : ''}
                          {account.banned ? ' · Banned' : ''}
                        </span>
                        <em>
                          V {toolLeft(account.idea_used, account.idea_free, account.idea_extra, account.god_mode)}
                          {' · '}
                          G {toolLeft(account.grants_used, account.grants_free, account.grants_extra, account.god_mode)}
                        </em>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="vl-admin__detail" aria-label="Selected account" data-lenis-prevent>
              {selected ? (
                <AccountDetail
                  account={selected}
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
                    if (!window.confirm(`Delete ${name}? Their reports and slots go with them.`)) return;
                    void run(`del:${selected.id}`, () => deleteAccount(selected.id));
                  }}
                />
              ) : (
                <p className="vl-admin__empty">Pick an account.</p>
              )}
            </section>
          </div>
        ) : (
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
  );
}

function AccountDetail({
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
}: {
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
}) {
  return (
    <>
      <header>
        <h1>{label(account)}</h1>
        <p>{[account.email, account.phone].filter(Boolean).join(' · ') || 'No contact details'}</p>
      </header>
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
          {account.role === 'admin' ? 'Admin' : 'Make admin'}
        </button>
        <button type="button" className={`vl-admin__btn${account.banned ? ' is-danger' : ''}`} disabled={Boolean(busy) || mine} onClick={onBan}>
          {account.banned ? 'Banned' : 'Ban'}
        </button>
        <button type="button" className="vl-admin__btn is-danger" disabled={Boolean(busy) || mine} onClick={onDelete}>
          Delete
        </button>
      </div>
      {account.god_mode && <p className="vl-admin__hint">Unlimited ignores the slot numbers. They still record how many runs this account has used.</p>}
    </>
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
