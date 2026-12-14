import { useEffect, useRef, useState } from 'react';
import { ChevronDown, LogOut, Moon, Plus, Receipt, Sun } from 'lucide-react';
import { OPS_PATH } from './admin/opsPath';
import { clearLandingSeen, VENTURE_LANDING_SYNC, type VentureTool } from './venture/landingGate';
import ProducticaLogo from './venture/ProducticaLogo';
import ToolSwitch from './venture/ToolSwitch';
import SlotDialog from './venture/SlotDialog';
import PaymentsPanel from './venture/PaymentsPanel';
import SupportPanel from './support/SupportPanel';
import { openSupportPanel } from './support/openSupport';
import { openPaymentsPanel } from './venture/openPayments';
import { openSlotDialog } from './venture/slots';
import { useVentureTheme } from './venture/theme';
import { useAuth } from '../auth/useAuth';

interface Props {
  active: VentureTool;
  account?: string | null;
  onSignOut: () => void;
  /** Admin stays on the same bar, without pretending a tool is open. */
  admin?: boolean;
}

export default function ToolChrome({ active, account, onSignOut, admin }: Props) {
  const { theme, toggle } = useVentureTheme();
  const { isAdmin } = useAuth();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const who = account?.trim() || 'Account';
  const initial = (who.match(/[A-Za-z0-9]/) || ['A'])[0].toUpperCase();

  const landingHref = active === 'grants' ? '/grants' : '/idea';
  const backToLanding = () => {
    clearLandingSeen(active);
    window.dispatchEvent(new Event(VENTURE_LANDING_SYNC));
  };

  return (
    <>
    <header className="vl-chrome">
      <div className="vl-chrome__bar">
        <ProducticaLogo href={admin ? '/' : landingHref} onClick={admin ? undefined : backToLanding} />
        <ToolSwitch active={active} idle={admin} />
        <div className="vl-chrome__end">
          {!admin && (
            <button type="button" className="vl-slot-cta" onClick={openSlotDialog}>
              <Plus size={14} strokeWidth={2.4} aria-hidden />
              <span>Add slots</span>
            </button>
          )}
          <div className="vl-chrome__account" ref={menuRef}>
            <button
              type="button"
              className="vl-account"
              aria-expanded={open}
              aria-haspopup="menu"
              onClick={() => setOpen(v => !v)}
            >
              <span className="vl-account__mark" aria-hidden>{initial}</span>
              <span className="vl-account__who">{who}</span>
              <ChevronDown size={14} aria-hidden />
            </button>
            {open && (
              <div className="vl-account__menu" role="menu">
                {isAdmin && (
                  <a role="menuitem" href={OPS_PATH} onClick={() => setOpen(false)}>
                    Foundry
                  </a>
                )}
                {!admin && (
                  <button type="button" role="menuitem" onClick={() => { setOpen(false); openPaymentsPanel(); }}>
                    <Receipt size={15} aria-hidden />
                    Payments
                  </button>
                )}
                {!admin && (
                  <button type="button" role="menuitem" onClick={() => { setOpen(false); openSupportPanel(); }}>
                    Help
                  </button>
                )}
                <button type="button" role="menuitem" onClick={() => { toggle(); setOpen(false); }}>
                  {theme === 'dark' ? <Sun size={15} aria-hidden /> : <Moon size={15} aria-hidden />}
                  {theme === 'dark' ? 'Light appearance' : 'Dark appearance'}
                </button>
                <button type="button" role="menuitem" onClick={() => { setOpen(false); onSignOut(); }}>
                  <LogOut size={15} aria-hidden />
                  Sign out
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
    {!admin && <SlotDialog module={active} />}
    {!admin && <PaymentsPanel />}
    {!admin && <SupportPanel tool={active} />}
    </>
  );
}
