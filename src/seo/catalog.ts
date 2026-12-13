import { landingStory } from '../modules/venture/landingContent';

export const SITE = 'https://productica.in';
export const GA_MEASUREMENT_ID = 'G-TS5CTZ6BLQ';
export const INDEXABLE =
  'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1';
export const NOINDEX = 'noindex, nofollow';

export interface SeoPage {
  path: string;
  title: string;
  description: string;
  robots: string;
  jsonLd: unknown[];
}

const ORG = {
  '@type': 'Organization',
  '@id': `${SITE}/#organization`,
  name: 'Productica',
  legalName: 'Productica AI Pvt. Ltd.',
  url: SITE,
  logo: `${SITE}/8.png`,
  email: 'info@productica.in',
  telephone: '+917069133331',
  sameAs: ['https://x.com/Productica_in', 'https://linkedin.com/company/productica-ai/'],
  address: {
    '@type': 'PostalAddress',
    streetAddress: '714-716, Homeland City, Nr. J. H. Ambani School, Udhna Magdalla Road, Vesu',
    addressLocality: 'Surat',
    addressRegion: 'Gujarat',
    postalCode: '395007',
    addressCountry: 'IN',
  },
  areaServed: { '@type': 'Country', name: 'India' },
  knowsAbout: [
    'Idea validation',
    'Startup grants',
    'Go-to-market strategy',
    'Product-market fit',
    'Syncoro IQ',
    'Grant matching',
    'Venture intelligence',
  ],
};

const WEBSITE = {
  '@type': 'WebSite',
  '@id': `${SITE}/#website`,
  url: SITE,
  name: 'Productica',
  publisher: { '@id': `${SITE}/#organization` },
  inLanguage: 'en-IN',
};

function crumbs(...items: { name: string; path: string }[]) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.name,
      item: `${SITE}${item.path}`,
    })),
  };
}

function faqPage(path: string, faqs: { q: string; a: string }[]) {
  return {
    '@type': 'FAQPage',
    '@id': `${SITE}${path}#faq`,
    mainEntity: faqs.map(item => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: { '@type': 'Answer', text: item.a },
    })),
  };
}

function howTo(path: string, name: string, description: string, steps: { title: string; body: string }[]) {
  return {
    '@type': 'HowTo',
    '@id': `${SITE}${path}#howto`,
    name,
    description,
    inLanguage: 'en-IN',
    step: steps.map((step, i) => ({
      '@type': 'HowToStep',
      position: i + 1,
      name: step.title,
      text: step.body,
    })),
  };
}

const VALIDATE_APP = {
  '@type': 'SoftwareApplication',
  '@id': `${SITE}/idea#app`,
  name: 'Productica Validate',
  url: `${SITE}/idea`,
  applicationCategory: 'BusinessApplication',
  operatingSystem: 'Web',
  offers: {
    '@type': 'AggregateOffer',
    priceCurrency: 'INR',
    lowPrice: '0',
    highPrice: '699',
  },
  description:
    'AI idea validation for founders: customers, competition, Syncoro IQ, Lean Canvas, and a practical next move before you build.',
  featureList: [
    'Idea Validation Report',
    'Syncoro IQ Test',
    'Customer and market mapping',
    'Lean Canvas and premortem',
    'Idea–Grants Matching',
  ],
  publisher: { '@id': `${SITE}/#organization` },
};

const GRANTS_APP = {
  '@type': 'SoftwareApplication',
  '@id': `${SITE}/grants#app`,
  name: 'Productica Grants',
  url: `${SITE}/grants`,
  applicationCategory: 'BusinessApplication',
  operatingSystem: 'Web',
  offers: {
    '@type': 'AggregateOffer',
    priceCurrency: 'INR',
    lowPrice: '0',
    highPrice: '699',
  },
  description:
    'Match an Indian startup to public grants and schemes by sector, stage, applicant type and location, then open the official page.',
  featureList: [
    'Grant matching shortlist',
    'Eligibility to review',
    'Stage alignment',
    'Official apply path',
  ],
  publisher: { '@id': `${SITE}/#organization` },
};

export const HOME: SeoPage = {
  path: '/',
  title: 'Productica | Idea Validation, Startup Grants & GTM Intelligence',
  description:
    'Validate startup ideas, match Indian grants, and plan GTM with Productica AI. Built for founders, incubators and universities. Backed by Syncoro.',
  robots: INDEXABLE,
  jsonLd: [
    { '@context': 'https://schema.org', ...ORG },
    { '@context': 'https://schema.org', ...WEBSITE },
    { '@context': 'https://schema.org', ...VALIDATE_APP },
    { '@context': 'https://schema.org', ...GRANTS_APP },
    {
      '@context': 'https://schema.org',
      ...crumbs(
        { name: 'Home', path: '/' },
        { name: 'Idea validation', path: '/idea' },
        { name: 'Grant matching', path: '/grants' },
      ),
    },
  ],
};

const IDEA: SeoPage = {
  path: '/idea',
  title: 'Startup Idea Validation | Productica Validate',
  description:
    'AI idea validation for founders in India: customers, competition, Syncoro IQ, Lean Canvas and next moves. Know the opportunity before you build.',
  robots: INDEXABLE,
  jsonLd: [
    { '@context': 'https://schema.org', ...ORG },
    { '@context': 'https://schema.org', ...VALIDATE_APP },
    { '@context': 'https://schema.org', ...faqPage('/idea', landingStory.idea.faqs) },
    {
      '@context': 'https://schema.org',
      ...howTo('/idea', 'Validate a startup idea with Productica', landingStory.idea.introBody, landingStory.idea.steps),
    },
    {
      '@context': 'https://schema.org',
      ...crumbs({ name: 'Home', path: '/' }, { name: 'Idea validation', path: '/idea' }),
    },
  ],
};

const GRANTS: SeoPage = {
  path: '/grants',
  title: 'Startup Grant Matching in India | Productica Grants',
  description:
    'Match your startup to Indian grants and government schemes by sector, stage and location. A shortlist with official pages — not a funding guarantee.',
  robots: INDEXABLE,
  jsonLd: [
    { '@context': 'https://schema.org', ...ORG },
    { '@context': 'https://schema.org', ...GRANTS_APP },
    { '@context': 'https://schema.org', ...faqPage('/grants', landingStory.grants.faqs) },
    {
      '@context': 'https://schema.org',
      ...howTo('/grants', 'Match startup grants with Productica', landingStory.grants.introBody, landingStory.grants.steps),
    },
    {
      '@context': 'https://schema.org',
      ...crumbs({ name: 'Home', path: '/' }, { name: 'Grant matching', path: '/grants' }),
    },
  ],
};

function leaf(
  path: string,
  title: string,
  description: string,
  crumb: string,
  robots = INDEXABLE,
): SeoPage {
  return {
    path,
    title,
    description,
    robots,
    jsonLd: [
      { '@context': 'https://schema.org', ...ORG },
      {
        '@context': 'https://schema.org',
        ...crumbs({ name: 'Home', path: '/' }, { name: crumb, path }),
      },
    ],
  };
}

export const SEO_PAGES: SeoPage[] = [
  HOME,
  IDEA,
  GRANTS,
  leaf('/about', 'About Productica AI Pvt. Ltd. | Our Story', 'The story of Productica AI Pvt. Ltd.: idea validation, grant matching and GTM intelligence for founders in India, from Surat and Vadodara.', 'About'),
  leaf('/terms', 'Terms of Service | Productica AI Pvt. Ltd.', 'Terms of service and legal terms for Productica, operated by Productica AI Pvt. Ltd.', 'Terms'),
  leaf('/events', 'Events | Productica', 'Productica events, workshops and community sessions for founders, students and incubators in India.', 'Events'),
  leaf('/blogs', 'Insights | Productica', 'Writing from Productica on idea validation, agentic AI, GTM and building ventures in India.', 'Insights'),
  leaf('/pricing', 'Pricing | Productica', 'Productica pricing for idea validation, grant matching, GTM modules and AI agent credits.', 'Pricing'),
  leaf('/founders', 'Idea Validation for Founders | Productica', 'Validate your startup idea, find product-market fit and build a GTM plan with evidence — not assumptions.', 'Founders'),
  leaf('/incubators', 'Idea Validation for Incubators | Productica', 'Help every founder in your cohort validate ideas faster and mentor with structured market intelligence.', 'Incubators'),
  leaf('/investors', 'Startup Diligence for Investors | Productica', 'Evaluate startups with structured market intelligence and evidence-backed idea validation.', 'Investors'),
  leaf('/researchers', 'Research Commercialisation | Productica', 'Turn research into real-world ventures with market validation and commercialisation support.', 'Researchers'),
  leaf('/universities', 'Campus Innovation | Productica', 'Support student founders, faculty innovators and university spinouts with AI-powered idea validation.', 'Universities'),
];

const COMING_SOON = leaf('/coming-soon', 'Coming soon | Productica', 'A Productica product in the works.', 'Coming soon', NOINDEX);

const FOUNDRY: SeoPage = {
  path: '/foundry',
  title: 'Productica',
  description: 'Productica',
  robots: NOINDEX,
  jsonLd: [],
};

const SHARE: SeoPage = {
  path: '/share',
  title: 'Shared report · Productica',
  description: 'A shared Productica report.',
  robots: NOINDEX,
  jsonLd: [],
};

export const STATIC_HTML_PAGES = SEO_PAGES.filter(page => page.path !== '/');

export function resolveSeo(pathname: string): SeoPage {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path === '/privacy') return SEO_PAGES.find(p => p.path === '/terms')!;
  if (path.startsWith('/share/')) return SHARE;
  if (path === '/foundry' || path.startsWith('/foundry/')) return FOUNDRY;
  if (path === '/coming-soon') return COMING_SOON;
  if (path === '/idea' || path.startsWith('/idea/')) return IDEA;
  if (path === '/grants' || path.startsWith('/grants/')) return GRANTS;
  return SEO_PAGES.find(p => p.path === path) || HOME;
}
