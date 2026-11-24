import { useEffect, useState } from 'react';

const KEY = 'productica.announce.seen';

export default function ProductAnnouncement() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    try {
      if (sessionStorage.getItem(KEY) === '1') return;
    } catch { /* private mode */ }
    setOpen(true);
  }, []);

  const dismiss = () => {
    try { sessionStorage.setItem(KEY, '1'); } catch { /* private mode */ }
    setOpen(false);
  };

  useEffect(() => {
    if (!open) return;
    const lenis = (window as unknown as { lenis?: { stop: () => void; start: () => void } }).lenis;
    lenis?.stop();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') dismiss(); };
    document.addEventListener('keydown', onKey);
    return () => { lenis?.start(); document.removeEventListener('keydown', onKey); };
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4" data-lenis-prevent>
      {/* backdrop */}
      <button
        type="button"
        className="absolute inset-0"
        style={{ background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(8px)' }}
        aria-label="Close"
        onClick={dismiss}
      />

      {/* card */}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="announce-title"
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: '400px',
          borderRadius: '28px',
          background: '#0c0c0d',
          border: '1px solid rgba(255,255,255,0.08)',
          boxShadow: '0 40px 120px rgba(0,0,0,0.6)',
          overflow: 'hidden',
          paddingTop: '72px',
        }}
      >
        {/* megaphone — floats top-right, partially outside card */}
        <img
          src="/announce-megaphone.png"
          alt=""
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: '-10px',
            right: '-4px',
            height: '180px',
            width: 'auto',
            pointerEvents: 'none',
            zIndex: 10,
          }}
        />

        {/* thin top accent line */}
        <div style={{
          position: 'absolute', top: 0, left: 0, right: 0, height: '2px',
          background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.35), transparent)',
        }} />

        {/* body */}
        <div style={{ padding: '0 28px 28px' }}>

          {/* label */}
          <span style={{
            display: 'inline-block',
            fontSize: '10px', fontWeight: 700,
            letterSpacing: '0.12em', textTransform: 'uppercase',
            color: 'rgba(255,255,255,0.35)',
            marginBottom: '10px',
          }}>
            New&nbsp;&nbsp;—&nbsp;&nbsp;Nov 2026
          </span>

          {/* headline */}
          <h2
            id="announce-title"
            style={{
              color: '#fff',
              fontSize: '2.5rem',
              fontWeight: 300,
              lineHeight: 1.0,
              letterSpacing: '-0.03em',
              margin: '0 0 6px',
              maxWidth: '10ch',
            }}
          >
            Two new<br />
            <strong style={{ fontWeight: 800 }}>products.</strong>
          </h2>

          <p style={{
            color: 'rgba(255,255,255,0.45)',
            fontSize: '13px',
            lineHeight: 1.6,
            margin: '12px 0 0',
            maxWidth: '26ch',
          }}>
            Validate your idea, then find grants that fund exactly that.
          </p>

          {/* divider */}
          <div style={{ height: '1px', background: 'rgba(255,255,255,0.07)', margin: '20px 0' }} />

          {/* CTAs */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <a
              href="/idea"
              onClick={dismiss}
              style={{
                display: 'block', textAlign: 'center',
                background: '#fff', color: '#000',
                borderRadius: '100px', padding: '14px 20px',
                fontSize: '14px', fontWeight: 700,
                textDecoration: 'none', letterSpacing: '-0.01em',
              }}
            >
              Validate idea
            </a>
            <a
              href="/grants"
              onClick={dismiss}
              style={{
                display: 'block', textAlign: 'center',
                background: 'transparent',
                border: '1px solid rgba(255,255,255,0.15)',
                color: '#fff',
                borderRadius: '100px', padding: '13px 20px',
                fontSize: '14px', fontWeight: 500,
                textDecoration: 'none',
              }}
            >
              Explore grants
            </a>
          </div>

          {/* dismiss */}
          <div style={{ textAlign: 'center', marginTop: '16px' }}>
            <button
              type="button"
              onClick={dismiss}
              style={{
                background: 'none', border: 'none', cursor: 'pointer',
                fontSize: '13px', color: 'rgba(255,255,255,0.3)',
                padding: '4px 8px',
              }}
            >
              Not now
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
