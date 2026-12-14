import { formatInr, type PaidOrder, type SlotModule } from './slots';

export type { PaidOrder };

export const SELLER = {
  legalName: 'PRODUCTICA AI PRIVATE LIMITED',
  cin: 'U62011GJ2026PTC181232',
  pan: 'AARCP3229J',
  tan: 'AHMP24726C',
  address: 'C/O Navrachna Education Society, Bhaili Road, Bhaily, Vadodara - 391410, Gujarat',
  place: 'Gujarat',
  signatory: 'Authorised Signatory',
};

export interface InvoiceBuyer {
  name: string;
  email: string;
  phone: string;
}

export function toolLabel(module: SlotModule) {
  return module === 'grants' ? 'Grants' : 'Validate';
}

export function invoiceNumber(order: PaidOrder) {
  if (order.invoice_no) return order.invoice_no;
  const day = (order.paid_at || order.created_at).slice(0, 10).replace(/-/g, '');
  return `PCAI/${day}/${order.id.replace(/-/g, '').slice(0, 8).toUpperCase()}`;
}

export function invoiceWhen(order: PaidOrder) {
  return new Date(order.paid_at || order.created_at).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  });
}

function esc(value: string) {
  return value.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] || ch));
}

function description(order: PaidOrder) {
  const tool = toolLabel(order.module);
  const n = order.slots;
  return `Prepaid ${tool} slots (${n} ${n === 1 ? 'slot' : 'slots'})`;
}

export function buildInvoiceHtml(order: PaidOrder, buyer: InvoiceBuyer) {
  const no = invoiceNumber(order);
  const when = invoiceWhen(order);
  const amount = formatInr(order.amount_paise);
  const payRef = order.provider_payment_id || order.provider_order_id || order.id;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Invoice ${esc(no)}</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #f4f4f1; color: #161616; font: 14px/1.45 Georgia, "Times New Roman", serif; }
  .sheet { width: min(720px, 100%); margin: 24px auto; padding: 36px 40px 32px; background: #fff; }
  h1 { margin: 0 0 4px; font-size: 22px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; }
  .kicker { margin: 0 0 22px; font-size: 11px; letter-spacing: 0.16em; text-transform: uppercase; color: #666; }
  .grid { display: grid; grid-template-columns: 1.2fr 0.8fr; gap: 28px; }
  h2 { margin: 0 0 8px; font-size: 11px; letter-spacing: 0.14em; text-transform: uppercase; color: #666; font-weight: 700; }
  p { margin: 0 0 6px; }
  .legal { font-size: 13px; }
  table { width: 100%; border-collapse: collapse; margin: 28px 0 16px; }
  th, td { padding: 10px 0; text-align: left; border-bottom: 1px solid #ddd; }
  th { font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; color: #666; font-weight: 700; }
  td.num, th.num { text-align: right; }
  .total td { border-bottom: 0; font-size: 16px; font-weight: 700; padding-top: 14px; }
  .note { margin-top: 18px; padding: 12px 14px; background: #f7f7f4; font-size: 12px; }
  .sign { margin-top: 40px; display: flex; justify-content: flex-end; }
  .sign div { text-align: right; }
  .sign strong { display: block; margin-top: 28px; }
  .fine { margin-top: 28px; font-size: 11px; color: #777; }
  @media print {
    body { background: #fff; }
    .sheet { margin: 0; width: auto; padding: 12mm 14mm; box-shadow: none; }
  }
</style>
</head>
<body>
  <article class="sheet">
    <h1>Invoice</h1>
    <p class="kicker">GST is not applicable</p>
    <div class="grid">
      <div>
        <h2>From</h2>
        <p class="legal"><strong>${esc(SELLER.legalName)}</strong></p>
        <p>${esc(SELLER.address)}</p>
        <p>CIN: ${esc(SELLER.cin)}</p>
        <p>PAN: ${esc(SELLER.pan)} · TAN: ${esc(SELLER.tan)}</p>
      </div>
      <div>
        <h2>Invoice</h2>
        <p><strong>${esc(no)}</strong></p>
        <p>${esc(when)} IST</p>
        <p>Place of supply: ${esc(SELLER.place)}</p>
        <h2 style="margin-top:16px">Bill to</h2>
        <p><strong>${esc(buyer.name || 'Customer')}</strong></p>
        ${buyer.email ? `<p>${esc(buyer.email)}</p>` : ''}
        ${buyer.phone ? `<p>${esc(buyer.phone)}</p>` : ''}
      </div>
    </div>
    <table>
      <thead>
        <tr><th>Description</th><th class="num">Qty</th><th class="num">Amount</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>${esc(description(order))}</td>
          <td class="num">1</td>
          <td class="num">${esc(amount)}</td>
        </tr>
        <tr>
          <td>GST</td>
          <td class="num">—</td>
          <td class="num">Not applicable</td>
        </tr>
        <tr class="total">
          <td>Total payable</td>
          <td></td>
          <td class="num">${esc(amount)}</td>
        </tr>
      </tbody>
    </table>
    <p class="note">GST is not applicable on this supply. This invoice is issued by ${esc(SELLER.legalName)}, an unregistered person for the purpose of GST.</p>
    <p>Paid in full${order.provider ? ` via ${esc(order.provider)}` : ''}. Payment reference: ${esc(payRef)}.</p>
    <div class="sign">
      <div>
        <p>For ${esc(SELLER.legalName)}</p>
        <strong>${esc(SELLER.signatory)}</strong>
      </div>
    </div>
    <p class="fine">Computer-generated invoice. No physical signature is required.</p>
  </article>
</body>
</html>`;
}

export function asPaidOrder(row: {
  id: string;
  module: string;
  pack_id?: string | null;
  slots: number;
  amount_paise: number;
  currency: string;
  paid_at?: string | null;
  created_at: string;
  invoice_no?: string | null;
  provider?: string | null;
  provider_order_id?: string | null;
  provider_payment_id?: string | null;
}): PaidOrder {
  return {
    id: row.id,
    module: row.module === 'grants' ? 'grants' : 'idea',
    pack_id: String(row.pack_id || ''),
    slots: Number(row.slots) || 0,
    amount_paise: Number(row.amount_paise) || 0,
    currency: row.currency || 'INR',
    paid_at: row.paid_at || null,
    created_at: row.created_at,
    invoice_no: row.invoice_no || null,
    provider: row.provider || null,
    provider_order_id: row.provider_order_id || null,
    provider_payment_id: row.provider_payment_id || null,
  };
}

export function buyerFromAccount(row: { email?: string | null; username?: string | null; phone?: string | null }): InvoiceBuyer {
  return {
    name: row.username ? `@${row.username}` : row.email || 'Customer',
    email: row.email || '',
    phone: row.phone || '',
  };
}

export function downloadInvoice(order: PaidOrder, buyer: InvoiceBuyer) {
  const html = buildInvoiceHtml(order, buyer);
  const name = `${invoiceNumber(order).replace(/\//g, '-')}.html`;
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const href = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = href;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(href);

  const printer = window.open('', '_blank', 'noopener,noreferrer,width=820,height=1000');
  if (!printer) return;
  printer.document.open();
  printer.document.write(html);
  printer.document.close();
  printer.focus();
  window.setTimeout(() => {
    try { printer.print(); } catch { /* popup print blocked */ }
  }, 350);
}
