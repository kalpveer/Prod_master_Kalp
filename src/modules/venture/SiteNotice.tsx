import { useEffect, useState } from 'react';
import { isSupabaseConfigured } from '../../lib/supabase';
import { emptySiteStatus, loadSiteStatus, type SiteStatus } from '../../lib/siteStatus';

const SEEN_KEY = 'productica.broadcast.seen';
const TOAST_MS = 10000;

function seenToken(status: SiteStatus) {
  return `${status.updated_at || ''}|${status.broadcast}|${status.broadcastStyle}`;
}

function alreadySeen(status: SiteStatus) {
  if (!status.broadcast) return true;
  try {
    return localStorage.getItem(SEEN_KEY) === seenToken(status);
  } catch {
    return false;
  }
}

export function useSiteStatus() {
  const [status, setStatus] = useState<SiteStatus>(emptySiteStatus);
  const [ready, setReady] = useState(!isSupabaseConfigured);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let alive = true;
    const pull = () => {
      void loadSiteStatus()
        .then(next => {
          if (!alive) return;
          setStatus(next);
          setReady(true);
        })
        .catch(() => {
          if (alive) setReady(true);
        });
    };
    pull();
    const tick = window.setInterval(pull, 20000);
    return () => {
      alive = false;
      window.clearInterval(tick);
    };
  }, []);

  return { status, ready };
}

export function SiteBanners({
  status,
  staff,
}: {
  status: SiteStatus;
  staff: boolean;
}) {
  const [hidden, setHidden] = useState(() => alreadySeen(status));

  useEffect(() => {
    setHidden(alreadySeen(status));
  }, [status.broadcast, status.broadcastStyle, status.updated_at]);

  const dismiss = () => {
    try {
      localStorage.setItem(SEEN_KEY, seenToken(status));
    } catch {
      /* private mode */
    }
    setHidden(true);
  };

  const toast = Boolean(status.broadcast) && !hidden && status.broadcastStyle === 'toast';

  useEffect(() => {
    if (!toast) return;
    const hide = window.setTimeout(dismiss, TOAST_MS);
    return () => window.clearTimeout(hide);
  }, [toast, status.updated_at, status.broadcast]);

  return (
    <>
      {status.maintenance && staff && (
        <div className="vl-site-banner is-staff" role="status">
          Maintenance is on. Validate and Grants are closed for everyone else.
        </div>
      )}
      {status.broadcast && !hidden && status.broadcastStyle !== 'toast' && (
        <div className="vl-site-banner" role="status">
          <p>{status.broadcast}</p>
          <button type="button" onClick={dismiss}>
            Dismiss
          </button>
        </div>
      )}
      {toast && (
        <div className="vl-site-toast" role="status">
          <p className="vl-desk-kicker">Productica</p>
          <p>{status.broadcast}</p>
          <button type="button" onClick={dismiss}>
            Dismiss
          </button>
        </div>
      )}
    </>
  );
}

export function MaintenanceScreen({ onSignOut }: { onSignOut?: () => void }) {
  return (
    <div className="vl-maint">
      <div className="vl-maint__box">
        <p className="vl-desk-kicker">Productica</p>
        <h1>We’ll be back shortly</h1>
        <p>Validate and Grants are closed for a short update. Anything you already ran is saved.</p>
        <div className="vl-maint__actions">
          <a href="/">Back to productica.in</a>
          {onSignOut && (
            <button type="button" onClick={onSignOut}>
              Sign out
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
