import type { ComponentType } from 'react';
import { OPS_PATH } from './admin/opsPath';
import type { VentureTool } from './venture/landingGate';

// Every app-style page (anything beyond the marketing site) is a module registered here.
// To add one: create src/modules/<name>/<Name>Module.tsx (default export a component),
// then add a line below. See docs/MODULES.md.
export interface AppModule {
  /** Route prefix, e.g. '/idea' also serves '/idea/anything'. */
  path: string;
  /** Shown in the header of the sign-in screen. */
  title: string;
  /** Signed-out visitors see the email sign-in instead of the page. */
  requiresAuth: boolean;
  /** Public landing shown before sign-in. */
  landing?: VentureTool;
  /** Lazy so the marketing site never downloads module code (or Supabase). */
  load: () => Promise<{ default: ComponentType }>;
}

export const modules: AppModule[] = [
  {
    path: '/idea',
    title: 'Productica',
    requiresAuth: true,
    landing: 'idea',
    load: () => import('./idea/IdeaModule'),
  },
  {
    path: OPS_PATH,
    title: 'Productica',
    requiresAuth: false,
    load: () => import('./admin/AdminModule'),
  },
  {
    path: '/grants',
    title: 'Productica',
    requiresAuth: true,
    landing: 'grants',
    load: () => import('./grants/GrantsModule'),
  },
];

export const findModule = (pathname: string) =>
  modules.find(m => pathname === m.path || pathname.startsWith(`${m.path}/`));
