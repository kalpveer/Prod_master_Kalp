import { useEffect, useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { openPaymentsPanel } from './openPayments';
import {
  beginSlotPurchase,
  confirmCashfreePayment,
  finishCashfreePurchase,
  formatInr,
  listSlotPacks,
  notifySlotsChanged,
  OPEN_SLOTS,
  openSlotDialog,
  recoverPaidSlotOrders,
  redeemSlotCode,
  type SlotModule,
  type SlotPack,
} from './slots';

const COPY: Record<SlotModule, { noun: string; nouns: string; title: string }> = {
  idea: { noun: 'validation', nouns: 'validations', title: 'Add validations' },
  grants: { noun: 'grant match', nouns: 'grant matches', title: 'Add grant matches' },
};

export function SlotPlus() {
  return (
    <button type="button" className="vl-slot-plus" aria-label="Add slots" onClick={openSlotDialog}>
      <Plus size={14} strokeWidth={2.4} />
    </button>
  );
}

export default function SlotDialog({ module }: { module: SlotModule }) {
  const copy = COPY[module];
  const [open, setOpen] = useState(false);
  const [packs, setPacks] = useState<SlotPack[]>([]);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const paying = useRef(false);

  const close = () => {
    if (busy) return;
    setOpen(false);
    setPendingId(null);
    setError('');
    setDone('');
    setCode('');
  };

  useEffect(() => {
    const onOpen = () => {
      setOpen(true);
      setError('');
      setDone('');
    };
    window.addEventListener(OPEN_SLOTS, onOpen);
    return () => window.removeEventListener(OPEN_SLOTS, onOpen);
  }, []);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    void listSlotPacks(module).then(rows => {
      if (alive) setPacks(rows);
    });
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (!busy) close();
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      alive = false;
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, module, busy]);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    void recoverPaidSlotOrders().then(added => {
      if (!alive || added <= 0) return;
      setDone(`${added} ${added === 1 ? 'slot' : 'slots'} added.`);
      notifySlotsChanged();
    });
    return () => {
      alive = false;
    };
  }, [open]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const orderId = params.get('slot_paid');
    if (!orderId) return;
    setOpen(true);
    setBusy(true);
    setError('');
    void confirmCashfreePayment(orderId)
      .then(() => {
        setDone('Slots added.');
        notifySlotsChanged();
      })
      .catch(e => setError((e as Error).message))
      .finally(() => {
        setBusy(false);
        params.delete('slot_paid');
        const query = params.toString();
        window.history.replaceState({}, '', `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`);
      });
  }, []);

  const buy = async (pack: SlotPack) => {
    if (paying.current || busy) return;
    paying.current = true;
    setBusy(true);
    setPendingId(pack.id);
    setError('');
    setDone('');
    try {
      const start = await beginSlotPurchase(module, pack.id);
      await finishCashfreePurchase(start);
      setDone(`${pack.slots} ${pack.slots === 1 ? 'slot' : 'slots'} added.`);
      notifySlotsChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      paying.current = false;
      setBusy(false);
      setPendingId(null);
    }
  };

  const redeem = async (event: React.FormEvent) => {
    event.preventDefault();
    if (code.trim().length < 4 || busy) return;
    setBusy(true);
    setError('');
    try {
      const next = await redeemSlotCode(module, code);
      setCode('');
      setDone(`${next.added} ${next.added === 1 ? 'slot' : 'slots'} added from your code.`);
      notifySlotsChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!open) return null;

  return (
    <div className="vl-pay" role="presentation" onMouseDown={close}>
      <div
        className="vl-pay__panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="slot-dialog-title"
        onMouseDown={event => event.stopPropagation()}
      >
        <div className="vl-pay__head">
          <div>
            <h2 id="slot-dialog-title">{copy.title}</h2>
            <p className="vl-pay__sub">
              These stay on {module === 'idea' ? 'Validate' : 'Grants'}. Pay with UPI or card, or redeem a code.
            </p>
          </div>
          <button type="button" className="vl-pay__close" aria-label="Close" onClick={close}>
            <X size={16} />
          </button>
        </div>

        {error && <p className="vl-pay__error" role="alert">{error}</p>}

        {done ? (
          <div className="vl-pay__done">
            <p>{done}</p>
            <button type="button" className="vl-pay__submit" onClick={close}>Done</button>
            <button
              type="button"
              className="vl-pay__back"
              onClick={() => {
                close();
                openPaymentsPanel();
              }}
            >
              Payments & invoices
            </button>
          </div>
        ) : (
          <>
            <PackBoard packs={packs} busy={busy} pendingId={pendingId} onChoose={item => void buy(item)} />
            <a className="vl-pay__custom" href="/#contact">Need another number? Contact us</a>
            <form className="vl-pay__redeem" onSubmit={redeem}>
              <div className="vl-pay__redeem-row">
                <input
                  value={code}
                  onChange={e => setCode(e.target.value)}
                  aria-label="Redemption code"
                  placeholder="Have a code"
                  autoComplete="off"
                  spellCheck={false}
                />
                <button type="submit" disabled={busy || code.trim().length < 4}>
                  {busy ? 'Checking…' : 'Redeem'}
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
}

function PackBoard({ packs, busy, pendingId, onChoose }: { packs: SlotPack[]; busy: boolean; pendingId?: string | null; onChoose: (pack: SlotPack) => void }) {
  if (!packs.length) return <p className="vl-pay__sub">Loading prices…</p>;
  const featured = packs.reduce((best, item) => (item.amountPaise / item.slots < best.amountPaise / best.slots ? item : best));
  const rest = packs.filter(item => item.id !== featured.id);
  return (
    <div className="vl-pay__board">
      <button type="button" className="vl-pay__feature" disabled={busy} onClick={() => onChoose(featured)}>
        <span className="vl-pay__count">{featured.slots}</span>
        <span className="vl-pay__unit">{featured.slots === 1 ? 'slot' : 'slots'}</span>
        <span className="vl-pay__price">{formatInr(featured.amountPaise)}</span>
        <span className="vl-pay__go">{busy && pendingId === featured.id ? 'Opening…' : 'Pay'}</span>
      </button>
      {rest.length > 0 && (
        <div className="vl-pay__rest">
          {rest.map(item => (
            <button key={item.id} type="button" className="vl-pay__alt" disabled={busy} onClick={() => onChoose(item)}>
              <span>{item.slots} {item.slots === 1 ? 'slot' : 'slots'}</span>
              <span>
                <strong>{formatInr(item.amountPaise)}</strong>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
