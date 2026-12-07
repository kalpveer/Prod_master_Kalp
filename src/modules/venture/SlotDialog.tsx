import { useEffect, useState } from 'react';
import { Plus, X } from 'lucide-react';
import {
  notifySlotsChanged,
  OPEN_SLOTS,
  openSlotDialog,
  redeemSlotCode,
  type SlotModule,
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
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  const close = () => {
    if (busy) return;
    setOpen(false);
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
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);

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
              These stay on {module === 'idea' ? 'Validate' : 'Grants'}. Redeem a code to add more.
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
        ) : (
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
        )}

        {!done && (
          <>
            <div className="vl-pay__soon" aria-disabled="true">
              <p>
                <strong>UPI</strong>
                <span>Coming soon</span>
              </p>
              <p>Pay with UPI when checkout is live. Codes work today.</p>
            </div>
            <a className="vl-pay__custom" href="/#contact">Need another number? Contact us</a>
          </>
        )}
      </div>
    </div>
  );
}
