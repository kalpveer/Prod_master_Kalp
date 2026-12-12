export type VentureTool = 'idea' | 'grants';

const key = (tool: VentureTool) => `productica.venturelab.entered.${tool}`;

/** True after the visitor has already continued past this tool's landing in this tab. */
export function landingSeen(tool: VentureTool) {
  try {
    return sessionStorage.getItem(key(tool)) === '1';
  } catch {
    return false;
  }
}

export function markLandingSeen(tool: VentureTool) {
  try {
    sessionStorage.setItem(key(tool), '1');
  } catch {
    /* private mode */
  }
}

export function clearLandingSeen(tool: VentureTool) {
  try {
    sessionStorage.removeItem(key(tool));
  } catch {
    /* private mode */
  }
}

/** Once a person is inside either tool, both tools open as the workspace, not the landing. */
export function markWorkspaceOpen() {
  markLandingSeen('idea');
  markLandingSeen('grants');
}

export function ideaHref() {
  return landingSeen('idea') ? '/idea#validate' : '/idea';
}

export function grantsHref() {
  return landingSeen('grants') ? '/grants#match' : '/grants';
}

/** A saved report, a linked match, or an in-tool hash opens the workspace. A plain visit stays on the landing. */
export function shouldSkipLanding(tool: VentureTool) {
  const params = new URLSearchParams(window.location.search);
  const hash = window.location.hash;
  if (tool === 'idea') return params.get('from') === 'grants' || Boolean(params.get('r')) || hash === '#validate';
  return Boolean(params.get('idea')) || hash === '#match';
}

/** Tool root URL with no deep-link params — the marketing landing, not the workspace. */
export function plainLandingTool(path: string, search = '', hash = '') {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  if (path === '/idea' || path.startsWith('/idea/')) {
    if (params.get('from') === 'grants' || params.get('r') || hash === '#validate') return null;
    return 'idea' as const;
  }
  if (path === '/grants' || path.startsWith('/grants/')) {
    if (params.get('idea') || hash === '#match') return null;
    return 'grants' as const;
  }
  return null;
}

/** Workspace when the URL skips the landing or this tab already continued past it. */
export function shouldOpenWorkspace(tool: VentureTool) {
  return shouldSkipLanding(tool) || landingSeen(tool);
}

export const VENTURE_LANDING_SYNC = 'venture-landing-sync';
