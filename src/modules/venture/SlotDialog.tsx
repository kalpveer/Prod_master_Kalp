import { useEffect, useState } from 'react';
import { Plus, X } from 'lucide-react';
import {
  beginSlotPurchase,
  confirmCheckoutPayment,
  finishRazorpayPurchase,
  formatInr,
  listSlotPacks,
  notifySlotsChanged,
  OPEN_SLOTS,
  openSlotDialog,
  redeemSlotCode,
  type CheckoutStart,
  type SlotModule,
  type SlotPack,
} from './slots';

const COPY: Record<SlotModule, { noun: string; nouns: string }> = {
  idea: { noun: 'validation', nouns: 'validations' },
  grants: { noun: 'grant match', nouns: 'grant matches' },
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
  const [pack, setPack] = useState<SlotPack | null>(null);
  const [order, setOrder] = useState<CheckoutStart | null>(null);
  const [method, setMethod] = useState<'upi' | 'card'>('upi');
  const [upi, setUpi] = useState('');
  const [card, setCard] = useState({ number: '', name: '', expiry: '', cvv: '' });
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  const close = () => {
    if (busy) return;
    setOpen(false);
    setPack(null);
    setOrder(null);
    setError('');
    setDone('');
    setUpi('');
    setCard({ number: '', name: '', expiry: '', cvv: '' });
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
      if (event.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      alive = false;
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, module]);

  const choose = async (next: SlotPack) => {
    setBusy(true);
    setError('');
    setDone('');
    setPack(next);
    try {
      const start = await beginSlotPurchase(module, next.id);
      if (start.mode === 'razorpay') {
        await finishRazorpayPurchase(start);
        setDone(`${next.slots} ${next.slots === 1 ? 'slot' : 'slots'} added.`);
        notifySlotsChanged();
        setPack(null);
      } else {
        setOrder(start);
        setMethod('upi');
      }
    } catch (e) {
      setError((e as Error).message);
      setPack(null);
    } finally {
      setBusy(false);
    }
  };

  const pay = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!order?.orderId || !pack || busy) return;
    const problem = method === 'upi' ? upiProblem(upi) : cardProblem(card);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError('');
    try {
      await new Promise(resolve => window.setTimeout(resolve, 700));
      await confirmCheckoutPayment(order.orderId);
      setDone(`${pack.slots} ${pack.slots === 1 ? 'slot' : 'slots'} added.`);
      notifySlotsChanged();
      setOrder(null);
      setPack(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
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
            <h2 id="slot-dialog-title">{order ? 'Pay' : module === 'idea' ? 'Add validations' : 'Add grant matches'}</h2>
            <p className="vl-pay__sub">
              {order
                ? `${pack?.slots} ${pack?.slots === 1 ? copy.noun : copy.nouns} on this tool.`
                : `These stay on ${module === 'idea' ? 'Validate' : 'Grants'}.`}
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
          </div>
        ) : order && pack ? (
          <form className="vl-pay__form" onSubmit={pay}>
            <p className="vl-pay__amount">{formatInr(order.amountPaise || pack.amountPaise)}</p>
            <div className="vl-pay__methods" role="tablist" aria-label="Payment method">
              <button type="button" role="tab" aria-selected={method === 'upi'} className={method === 'upi' ? 'is-on' : ''} onClick={() => setMethod('upi')}>UPI</button>
              <button type="button" role="tab" aria-selected={method === 'card'} className={method === 'card' ? 'is-on' : ''} onClick={() => setMethod('card')}>Card</button>
            </div>
            {method === 'upi' ? (
              <label className="vl-pay__field">
                <span>UPI ID</span>
                <input value={upi} onChange={e => setUpi(e.target.value)} autoComplete="off" placeholder="name@upi" inputMode="email" />
              </label>
            ) : (
              <>
                <label className="vl-pay__field">
                  <span>Card number</span>
                  <input value={card.number} onChange={e => setCard(c => ({ ...c, number: e.target.value }))} inputMode="numeric" autoComplete="cc-number" placeholder="1234 5678 9012 3456" />
                </label>
                <label className="vl-pay__field">
                  <span>Name on card</span>
                  <input value={card.name} onChange={e => setCard(c => ({ ...c, name: e.target.value }))} autoComplete="cc-name" placeholder="Name" />
                </label>
                <div className="vl-pay__split">
                  <label className="vl-pay__field">
                    <span>Expiry</span>
                    <input value={card.expiry} onChange={e => setCard(c => ({ ...c, expiry: e.target.value }))} autoComplete="cc-exp" placeholder="MM/YY" />
                  </label>
                  <label className="vl-pay__field">
                    <span>CVV</span>
                    <input value={card.cvv} onChange={e => setCard(c => ({ ...c, cvv: e.target.value }))} inputMode="numeric" autoComplete="cc-csc" placeholder="123" />
                  </label>
                </div>
              </>
            )}
            <div className="vl-pay__actions">
              <button type="button" className="vl-pay__back" disabled={busy} onClick={() => { setOrder(null); setPack(null); setError(''); }}>Back</button>
              <button type="submit" className="vl-pay__submit" disabled={busy}>
                {busy ? 'Processing…' : `Pay ${formatInr(order.amountPaise || pack.amountPaise)}`}
              </button>
            </div>
          </form>
        ) : (
          <PackBoard packs={packs} busy={busy} pendingId={pack?.id} onChoose={item => void choose(item)} />
        )}

        {!order && !done && (
          <>
            <a className="vl-pay__custom" href="/#contact">Need another number? Contact us</a>
            <form className="vl-pay__redeem" onSubmit={redeem}>
              <div className="vl-pay__redeem-row">
                <input value={code} onChange={e => setCode(e.target.value)} aria-label="Redemption code" placeholder="Have a code" autoComplete="off" spellCheck={false} />
                <button type="submit" disabled={busy || code.trim().length < 4}>{busy ? 'Checking…' : 'Redeem'}</button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
}

function PackBoard({ packs, busy, pendingId, onChoose }: { packs: SlotPack[]; busy: boolean; pendingId?: string; onChoose: (pack: SlotPack) => void }) {
  if (!packs.length) return <p className="vl-pay__sub">Loading prices…</p>;
  const featured = packs.reduce((best, item) => (item.amountPaise / item.slots < best.amountPaise / best.slots ? item : best));
  const rest = packs.filter(item => item.id !== featured.id);
  return (
    <div className="vl-pay__board">
      <button type="button" className="vl-pay__feature" disabled={busy} onClick={() => onChoose(featured)}>
        <span className="vl-pay__count">{featured.slots}</span>
        <span className="vl-pay__unit">{featured.slots === 1 ? 'slot' : 'slots'}</span>
        <span className="vl-pay__price">{formatInr(featured.amountPaise)}</span>
        <span className="vl-pay__each">{eachLabel(featured)}</span>
        <span className="vl-pay__go">{busy && pendingId === featured.id ? 'Opening…' : 'Continue'}</span>
      </button>
      {rest.length > 0 && (
        <div className="vl-pay__rest">
          {rest.map(item => (
            <button key={item.id} type="button" className="vl-pay__alt" disabled={busy} onClick={() => onChoose(item)}>
              <span>{item.slots} {item.slots === 1 ? 'slot' : 'slots'}</span>
              <span>
                <strong>{formatInr(item.amountPaise)}</strong>
                {item.slots > 1 && <small>{eachLabel(item)}</small>}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function eachLabel(pack: SlotPack) {
  if (pack.slots <= 1) return 'One run';
  return `${formatInr(Math.round(pack.amountPaise / pack.slots))} each`;
}

function upiProblem(value: string) {
  return /^[\w.\-]{2,}@[a-zA-Z]{2,}$/.test(value.trim()) ? '' : 'Enter a UPI ID like name@upi.';
}

function cardProblem(card: { number: string; name: string; expiry: string; cvv: string }) {
  const digits = card.number.replace(/\D/g, '');
  if (digits.length < 12 || digits.length > 19) return 'Enter the card number.';
  if (card.name.trim().length < 2) return 'Enter the name on the card.';
  const match = /^(\d{2})\s*\/\s*(\d{2})$/.exec(card.expiry.trim());
  if (!match) return 'Enter the expiry as MM/YY.';
  const month = Number(match[1]);
  const year = 2000 + Number(match[2]);
  if (month < 1 || month > 12) return 'Enter a valid expiry.';
  const end = new Date(year, month, 1);
  if (end <= new Date()) return 'This card has expired.';
  if (!/^\d{3,4}$/.test(card.cvv.trim())) return 'Enter the CVV.';
  return '';
}
