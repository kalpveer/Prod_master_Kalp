export const OPEN_PAYMENTS = 'productica-open-payments';

export function openPaymentsPanel() {
  window.dispatchEvent(new Event(OPEN_PAYMENTS));
}
