import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useAuth } from '../../auth/useAuth';
import { getSupabase } from '../../lib/supabase';
import {
  downloadInvoice,
  invoiceNumber,
  invoiceWhen,
  toolLabel,
  type InvoiceBuyer,
  type PaidOrder,
} from './invoice';
import { OPEN_PAYMENTS } from './openPayments';
import { formatInr, listPaidOrders } from './slots';

export default function PaymentsPanel() {
  const { user, displayName } = useAuth();
  const [open, setOpen] = useState(false);
  const [orders, setOrders] = useState<PaidOrder[] | null>(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');

  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener(OPEN_PAYMENTS, onOpen);
    return () => window.removeEventListener(OPEN_PAYMENTS, onOpen);
  }, []);

  useEffect(() => {
    if (!open) return;
    setError('');
    let alive = true;
    void listPaidOrders()
      .then(rows => { if (alive) setOrders(rows); })
      .catch(e => { if (alive) setError((e as Error).message); });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      alive = false;
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);

  const buyer = async (): Promise<InvoiceBuyer> => {
    const email = user?.email || '';
    const phoneMeta = typeof user?.user_metadata?.phone === 'string' ? user.user_metadata.phone : '';
    let phone = phoneMeta;
    try {
      const { data } = await getSupabase().from('profiles').select('phone, username, email').maybeSingle();
      phone = String(data?.phone || phoneMeta || '');
      return {
        name: displayName || (data?.username ? `@${data.username}` : '') || String(data?.email || email) || 'Customer',
        email: String(data?.email || email),
        phone,
      };
    } catch {
      return { name: displayName || email || 'Customer', email, phone };
    }
  };

  const save = async (order: PaidOrder) => {
    setBusyId(order.id);
    setError('');
    try {
      await downloadInvoice(order, await buyer());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusyId('');
    }
  };

  if (!open) return null;

  return (
    <div className="vl-pay" role="presentation" onMouseDown={() => setOpen(false)}>
      <div
        className="vl-pay__panel vl-bills"
        role="dialog"
        aria-modal="true"
        aria-labelledby="payments-title"
        onMouseDown={event => event.stopPropagation()}
      >
        <div className="vl-pay__head">
          <div>
            <h2 id="payments-title">Payments</h2>
            <p className="vl-pay__sub">Paid slot packs on this account, for Validate and Grants. Download an invoice for your records.</p>
          </div>
          <button type="button" className="vl-pay__close" aria-label="Close" onClick={() => setOpen(false)}>
            <X size={16} />
          </button>
        </div>

        {error && <p className="vl-pay__error" role="alert">{error}</p>}

        {orders === null ? (
          <p className="vl-pay__sub">Loading payments…</p>
        ) : orders.length === 0 ? (
          <p className="vl-pay__sub">No payments yet. Codes do not create an invoice.</p>
        ) : (
          <ul className="vl-bills__list">
            {orders.map(order => (
              <li key={order.id}>
                <div>
                  <strong>{invoiceNumber(order)}</strong>
                  <span>
                    {toolLabel(order.module)} · {order.slots} {order.slots === 1 ? 'slot' : 'slots'} · {formatInr(order.amount_paise)}
                  </span>
                  <em>{invoiceWhen(order)}</em>
                </div>
                <button type="button" disabled={busyId === order.id} onClick={() => void save(order)}>
                  {busyId === order.id ? 'Preparing PDF…' : 'Download PDF'}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
