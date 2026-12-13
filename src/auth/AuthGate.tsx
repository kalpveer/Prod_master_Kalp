import { useEffect, useState, type ReactNode } from 'react';
import { useAuth } from './useAuth';
import LoginScreen from './LoginScreen';
import ToolLanding from '../modules/ToolLanding';
import { landingCopy } from '../modules/venture/landingCopy';
import {
  markWorkspaceOpen,
  shouldOpenWorkspace,
  VENTURE_LANDING_SYNC,
  type VentureTool,
} from '../modules/venture/landingGate';
import { VentureTheme } from '../modules/venture/theme';
import { MaintenanceScreen, SiteBanners, useSiteStatus } from '../modules/venture/SiteNotice';

// Landing stays up for signed-in people too. Entering the tool, or a direct report link, leaves it.
export default function AuthGate({ title, landing, children }: { title: string; landing?: VentureTool; children: ReactNode }) {
  const { configured, loading, session, passwordRecovery, isAdmin, roleReady, signOut } = useAuth();
  const { status, ready: siteReady } = useSiteStatus();
  const [askedToEnter, setAskedToEnter] = useState(() => !landing || shouldOpenWorkspace(landing));
  const showLanding = Boolean(landing) && !askedToEnter && !passwordRecovery;

  useEffect(() => {
    if (!landing) return;
    const sync = () => setAskedToEnter(shouldOpenWorkspace(landing));
    window.addEventListener('popstate', sync);
    window.addEventListener(VENTURE_LANDING_SYNC, sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener(VENTURE_LANDING_SYNC, sync);
    };
  }, [landing]);

  const enter = () => {
    markWorkspaceOpen();
    setAskedToEnter(true);
  };

  const waiting = loading || (Boolean(session) && !roleReady) || !siteReady;

  const screen = showLanding && landing ? (
    <ToolLanding
      kind={landing}
      ctaLabel={landingCopy[landing].ctaLabel}
      onEnter={enter}
    />
  ) : !configured ? (
      <div className="min-h-screen bg-black text-white flex items-center justify-center px-6">
        <div className="max-w-md">
          <p className="text-[10px] font-mono uppercase tracking-[0.3em] text-white/30 mb-4">Not configured</p>
          <h1 className="text-3xl font-light tracking-tighter">Accounts are <span className="font-semibold">not set up yet.</span></h1>
          <p className="mt-4 text-sm text-white/50">
            Add <code className="text-white/70">VITE_SUPABASE_URL</code> and <code className="text-white/70">VITE_SUPABASE_ANON_KEY</code> to
            your environment and restart the dev server.
          </p>
        </div>
      </div>
  ) : waiting ? (
      <div className="min-h-screen bg-black flex items-center justify-center">
        <span className="w-5 h-5 rounded-full border-2 border-white/20 border-t-white animate-spin" aria-label="Loading" />
      </div>
  ) : !session || passwordRecovery ? (
    <LoginScreen title={title} active={landing === 'grants' ? 'grants' : 'idea'} />
  ) : status.maintenance && !isAdmin ? (
    <MaintenanceScreen onSignOut={() => void signOut()} />
  ) : (
    <>{children}</>
  );

  return (
    <VentureTheme>
      <SiteBanners status={status} staff={isAdmin} />
      {screen}
    </VentureTheme>
  );
}
