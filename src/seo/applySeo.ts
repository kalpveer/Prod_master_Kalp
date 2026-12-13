import { GA_MEASUREMENT_ID, SITE, type SeoPage } from './catalog';

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
    dataLayer?: unknown[];
    __producticaTitle?: string;
  }
}

function upsertMeta(attr: 'name' | 'property', key: string, content: string) {
  const selector = `meta[${attr}="${key}"]`;
  let el = document.head.querySelector(selector) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertLink(rel: string, href: string, extra?: { hreflang?: string }) {
  const selector = extra?.hreflang
    ? `link[rel="${rel}"][hreflang="${extra.hreflang}"]`
    : `link[rel="${rel}"]:not([hreflang])`;
  let el = document.head.querySelector(selector) as HTMLLinkElement | null;
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', rel);
    if (extra?.hreflang) el.setAttribute('hreflang', extra.hreflang);
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

export function applySeo(page: SeoPage) {
  const url = `${SITE}${page.path === '/' ? '/' : page.path}`;
  document.title = page.title;
  window.__producticaTitle = page.title;

  upsertMeta('name', 'description', page.description);
  upsertMeta('name', 'robots', page.robots);
  upsertMeta('name', 'google-site-verification', 'BCdfKImQ0N51b5_xLpNomP6WsJkBXKEGwNAnQRTZc0o');
  upsertMeta('name', 'author', 'Productica AI Pvt. Ltd.');
  upsertLink('canonical', url);
  upsertLink('alternate', url, { hreflang: 'en-IN' });
  upsertLink('alternate', url, { hreflang: 'x-default' });

  upsertMeta('property', 'og:title', page.title);
  upsertMeta('property', 'og:description', page.description);
  upsertMeta('property', 'og:url', url);
  upsertMeta('property', 'og:type', 'website');
  upsertMeta('property', 'og:site_name', 'Productica');
  upsertMeta('property', 'og:locale', 'en_IN');
  upsertMeta('property', 'og:image', `${SITE}/8.png`);
  upsertMeta('property', 'og:image:alt', 'Productica');

  upsertMeta('name', 'twitter:card', 'summary_large_image');
  upsertMeta('name', 'twitter:title', page.title);
  upsertMeta('name', 'twitter:description', page.description);
  upsertMeta('name', 'twitter:image', `${SITE}/8.png`);
  upsertMeta('name', 'twitter:site', '@Productica_in');

  let ld = document.getElementById('seo-jsonld') as HTMLScriptElement | null;
  if (!ld) {
    ld = document.createElement('script');
    ld.id = 'seo-jsonld';
    ld.type = 'application/ld+json';
    document.head.appendChild(ld);
  }
  ld.textContent = JSON.stringify(page.jsonLd);
}

let sentFirstView = false;

export function trackPageView(page: SeoPage) {
  if (typeof window.gtag !== 'function') return;
  const url = `${SITE}${page.path === '/' ? '/' : page.path}`;
  if (!sentFirstView) {
    sentFirstView = true;
    return;
  }
  window.gtag('event', 'page_view', {
    page_title: page.title,
    page_location: url,
    page_path: page.path,
    send_to: GA_MEASUREMENT_ID,
  });
}
