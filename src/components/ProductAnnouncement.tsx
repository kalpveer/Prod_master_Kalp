import { useEffect, useState } from 'react';

const KEY = 'productica.announce.seen';

export default function ProductAnnouncement() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    try {
      if (sessionStorage.getItem(KEY) === '1') return;
    } catch {
      /* private mode still shows it */
    }
    setOpen(true);
  }, []);

  const dismiss = () => {
    try {
      sessionStorage.setItem(KEY, '1');
    } catch {
      /* private mode */
    }
    setOpen(false);
  };

  useEffect(() => {
    if (!open) return;
    const lenis = (window as unknown as { lenis?: { stop: () => void; start: () => void } }).lenis;
    lenis?.stop();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') dismiss();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      lenis?.start();
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4" data-lenis-prevent>
      <button type="button" className="absolute inset-0 bg-black/80" aria-label="Close announcement" onClick={dismiss} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="announce-title"
        className="relative w-full max-w-[420px] pt-20"
      >
        <img
          src="/announce-megaphone.png"
          alt=""
          className="pointer-events-none absolute -top-2 right-1 z-10 h-44 w-auto"
        />
        <div className="rounded-[28px] border border-white/10 bg-[#0c0c0d] px-7 pb-6 pt-8 text-white shadow-[0_24px_80px_rgba(0,0,0,0.55)]">
          <h2 id="announce-title" className="max-w-[12ch] text-[2.35rem] font-light leading-[0.95] tracking-tight">
            Two new
            <span className="mt-1 block font-semibold">products.</span>
          </h2>
          <p className="mt-4 max-w-[28ch] text-sm leading-relaxed text-white/60">
            Idea validation and grant matching are live. Test the idea, then see which grants fit it.
          </p>
          <div className="mt-7 flex flex-col gap-2">
            <a
              href="/idea"
              onClick={dismiss}
              className="rounded-full bg-white py-3 text-center text-sm font-medium text-black"
            >
              Validate idea
            </a>
            <a
              href="/grants"
              onClick={dismiss}
              className="rounded-full border border-white/20 py-3 text-center text-sm font-medium text-white"
            >
              Explore grants
            </a>
          </div>
          <button type="button" onClick={dismiss} className="mt-4 text-sm text-white/40 hover:text-white">
            Not now
          </button>
        </div>
      </div>
    </div>
  );
}
