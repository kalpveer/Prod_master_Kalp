import html2pdf from 'html2pdf.js';
import { type PaidOrder, type SlotModule } from './slots';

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

function rupees(paise: number) {
  return `Rs ${Math.round(paise / 100).toLocaleString('en-IN')}`;
}

function esc(value: string) {
  return value.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] || ch));
}

function description(order: PaidOrder) {
  const n = order.slots;
  return `Prepaid ${toolLabel(order.module)} slots (${n} ${n === 1 ? 'slot' : 'slots'})`;
}

async function logoDataUrl() {
  const res = await fetch(`${window.location.origin}/8.png`);
  if (!res.ok) return '';
  const blob = await res.blob();
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function waitForImages(root: HTMLElement) {
  return Promise.all(
    [...root.querySelectorAll('img')].map(img => {
      if (img.complete) return Promise.resolve();
      return new Promise<void>(resolve => {
        img.onload = () => resolve();
        img.onerror = () => resolve();
      });
    }),
  );
}

function invoiceMarkup(order: PaidOrder, buyer: InvoiceBuyer, logoSrc: string) {
  const no = invoiceNumber(order);
  const amount = rupees(order.amount_paise);
  const payRef = order.provider_payment_id || order.provider_order_id || order.id;
  const paidVia = order.provider ? `Paid via ${esc(order.provider)}.` : 'Paid in full.';
  const mark = logoSrc
    ? `<img src="${logoSrc}" alt="Productica" width="48" height="48" style="width:48px;height:48px;border-radius:8px;object-fit:cover;flex:none;" />`
    : '';
  return `
    <div style="width:680px;padding:48px 52px;background:#fff;color:#111;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.45;">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:24px;border-bottom:1px solid #ddd;padding-bottom:18px;margin-bottom:22px;">
        <div style="display:flex;align-items:center;gap:14px;">
          ${mark}
          <div>
            <div style="font-size:22px;font-weight:700;letter-spacing:0.04em;">INVOICE</div>
            <div style="margin-top:4px;font-size:12px;color:#444;">GST not applicable</div>
          </div>
        </div>
        <div style="text-align:right;font-size:12px;">
          <div style="font-weight:700;">${esc(no)}</div>
          <div style="margin-top:4px;color:#444;">${esc(invoiceWhen(order))} IST</div>
        </div>
      </div>
      <div style="display:flex;justify-content:space-between;gap:32px;margin-bottom:28px;">
        <div style="flex:1;">
          <div style="font-size:10px;letter-spacing:0.12em;text-transform:uppercase;color:#666;margin-bottom:6px;">From</div>
          <div style="font-weight:700;">${esc(SELLER.legalName)}</div>
          <div>${esc(SELLER.address)}</div>
          <div>CIN: ${esc(SELLER.cin)}</div>
          <div>PAN: ${esc(SELLER.pan)}</div>
          <div>TAN: ${esc(SELLER.tan)}</div>
        </div>
        <div style="flex:1;">
          <div style="font-size:10px;letter-spacing:0.12em;text-transform:uppercase;color:#666;margin-bottom:6px;">Bill to</div>
          <div style="font-weight:700;">${esc(buyer.name || 'Customer')}</div>
          ${buyer.email ? `<div>${esc(buyer.email)}</div>` : ''}
          ${buyer.phone ? `<div>${esc(buyer.phone)}</div>` : ''}
          <div style="margin-top:10px;color:#444;">Place of supply: ${esc(SELLER.place)}</div>
        </div>
      </div>
      <table style="width:100%;border-collapse:collapse;">
        <thead>
          <tr>
            <th style="text-align:left;font-size:10px;letter-spacing:0.12em;text-transform:uppercase;color:#666;border-bottom:1px solid #ddd;padding:0 0 8px;">Description</th>
            <th style="text-align:right;font-size:10px;letter-spacing:0.12em;text-transform:uppercase;color:#666;border-bottom:1px solid #ddd;padding:0 0 8px;">Amount</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style="padding:12px 0;border-bottom:1px solid #eee;">${esc(description(order))}</td>
            <td style="padding:12px 0;border-bottom:1px solid #eee;text-align:right;">${esc(amount)}</td>
          </tr>
          <tr>
            <td style="padding:12px 0;font-weight:700;">Total</td>
            <td style="padding:12px 0;text-align:right;font-weight:700;">${esc(amount)}</td>
          </tr>
        </tbody>
      </table>
      <p style="margin:18px 0 0;">GST not applicable.</p>
      <p style="margin:8px 0 0;color:#444;">${paidVia} Payment reference: ${esc(payRef)}.</p>
      <div style="margin-top:48px;text-align:right;">
        <div>For ${esc(SELLER.legalName)}</div>
        <div style="margin-top:28px;font-weight:700;">${esc(SELLER.signatory)}</div>
      </div>
    </div>
  `;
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

export async function downloadInvoice(order: PaidOrder, buyer: InvoiceBuyer) {
  const logoSrc = await logoDataUrl().catch(() => '');
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:0;top:0;width:794px;background:#fff;opacity:0;pointer-events:none;z-index:-1;';
  host.innerHTML = invoiceMarkup(order, buyer, logoSrc);
  document.body.appendChild(host);
  const sheet = host.firstElementChild as HTMLElement;
  await waitForImages(host);
  try {
    await html2pdf()
      .set({
        margin: 10,
        filename: `${invoiceNumber(order).replace(/\//g, '-')}.pdf`,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true, logging: false, backgroundColor: '#ffffff' },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
      })
      .from(sheet)
      .save();
  } finally {
    host.remove();
  }
}
