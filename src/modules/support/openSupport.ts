export const OPEN_SUPPORT = 'productica-open-support';

export function openSupportPanel() {
  window.dispatchEvent(new Event(OPEN_SUPPORT));
}
