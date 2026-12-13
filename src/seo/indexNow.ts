import { SEO_PAGES, SITE } from './catalog';

export const INDEXNOW_KEY = 'e09c7db83c752e66f53520d022ddde9d';

export const INDEXNOW_URLS = SEO_PAGES.map(page =>
  page.path === '/' ? `${SITE}/` : `${SITE}${page.path}`,
);
