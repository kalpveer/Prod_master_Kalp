/* eslint-disable */
// Official apply pages. Prefer these over model-invented URLs.

export const OFFICIAL_SCHEME_HREFS: Record<string, string> = {
  sisfs: 'https://seedfund.startupindia.gov.in/',
  prayas: 'https://nidhi-prayas.org/',
  big: 'https://www.birac.nic.in/',
  msme: 'https://innovative.msme.gov.in/',
  aim: 'https://aim.gov.in/',
  meity: 'https://msh.meity.gov.in/',
  ssip: 'https://www.ssipgujarat.in/',
  dpiit: 'https://www.startupindia.gov.in/',
};

const NAME_HINTS: { test: RegExp; id: string }[] = [
  { test: /seed\s*fund|sisfs/i, id: 'sisfs' },
  { test: /nidhi[-\s]?prayas|\bprayas\b/i, id: 'prayas' },
  { test: /biotechnology ignition|birac/i, id: 'big' },
  { test: /msme innovative|msme-innovative/i, id: 'msme' },
  { test: /atal innovation|\baim\b/i, id: 'aim' },
  { test: /meity startup|meity startup hub|msh\.meity/i, id: 'meity' },
  { test: /student startup and innovation|\bssip\b/i, id: 'ssip' },
  { test: /dpiit|startup recognition/i, id: 'dpiit' },
];

const DEAD_HOSTS: Record<string, string> = {
  'nstedb.com': OFFICIAL_SCHEME_HREFS.prayas,
  'www.nstedb.com': OFFICIAL_SCHEME_HREFS.prayas,
  'ssip.gujarat.gov.in': OFFICIAL_SCHEME_HREFS.ssip,
  'www.ssip.gujarat.gov.in': OFFICIAL_SCHEME_HREFS.ssip,
};

const FALLBACK = 'https://www.startupindia.gov.in/';

export function cleanGrantUrl(raw: string): string | null {
  let s = String(raw || '').trim();
  const md = s.match(/\((https?:\/\/[^)\s]+)\)/i);
  if (md) s = md[1];
  s = s.replace(/^<|>$/g, '').replace(/^['"`]+|['"`]+$/g, '');
  s = s.replace(/\\+$/g, '');
  s = s.replace(/[.,;:)\]]+$/g, '');
  s = s.replace(/\s+/g, '');
  if (/^www\./i.test(s)) s = `https://${s}`;
  s = s.replace(/^(https?:\/\/)+/i, match => (match.toLowerCase().startsWith('https') ? 'https://' : 'http://'));
  if (!/^https?:\/\//i.test(s)) return null;
  try {
    const u = new URL(s);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    if (!u.hostname.includes('.')) return null;
    const mapped = DEAD_HOSTS[u.hostname.toLowerCase()];
    if (mapped) return mapped;
    if (/birac\.nic\.in$/i.test(u.hostname) && /\/big\.php$/i.test(u.pathname)) return OFFICIAL_SCHEME_HREFS.big;
    return u.toString();
  } catch {
    return null;
  }
}

export function officialHrefForName(name: string): string | null {
  const hit = NAME_HINTS.find(h => h.test.test(name));
  return hit ? OFFICIAL_SCHEME_HREFS[hit.id] : null;
}

export function resolveSchemeHref(name: string, href: string): string {
  const official = officialHrefForName(name);
  if (official) return official;
  return cleanGrantUrl(href) || FALLBACK;
}

export function repairGrantReportLinks(text: string): string {
  if (!text) return '';
  return text.replace(/https?:\/\/[^\s<>")]+/gi, url => cleanGrantUrl(url) || url);
}
