import { useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import { ArrowRight, ArrowUpRight, ChevronDown } from 'lucide-react';
import { markWorkspaceOpen } from '../venture/landingGate';
import type { IdeaReportSummary } from '../idea/types';
import { extractApplyLinks, isHttpUrl, linkifyMarkdown } from './linkify';
import { prepareGrantReport } from './reportMarkdown';
import type { GrantMatch } from './catalog';
import { resolveSchemeHref } from '../../../api/_lib/schemeLinks';

interface Props {
  busy: boolean;
  report: string;
  readyMatches: GrantMatch[];
  laterMatches: GrantMatch[];
  source: IdeaReportSummary | null;
  onAdjust: () => void;
}

export default function GrantResults({
  busy,
  report,
  readyMatches,
  laterMatches,
  source,
  onAdjust,
}: Props) {
  const applyLinks = useMemo(() => extractApplyLinks(report), [report]);
  const sections = useMemo(() => briefingSections(report), [report]);
  const cards = [...readyMatches, ...laterMatches];
  const extraLinks = applyLinks.filter(link => !cards.some(m => m.scheme.href === link.href));
  const empty = !busy && !report && cards.length === 0 && extraLinks.length === 0;

  return (
    <section id="results" className="vl-gr mt-14 scroll-mt-8">
      <header className="vl-gr__head">
        <div>
          <h2 className="vl-gr__title">Your matches</h2>
          <p className="vl-gr__lede">
            {busy
              ? 'Updating this shortlist.'
              : empty
                ? 'No schemes came back for these answers.'
                : summaryLine(readyMatches.length, laterMatches.length)}
          </p>
        </div>
        <button type="button" className="vl-gr__adjust" onClick={onAdjust}>
          Adjust answers
        </button>
      </header>

      {busy ? (
        <div className="vl-gr__busy" role="status">
          <span className="vl-gr__busy-dot" />
          Finding schemes that fit this venture.
        </div>
      ) : (
        <>
          {source && (
            <a href={`/idea?r=${source.id}`} onClick={markWorkspaceOpen} className="vl-gr__source">
              <span>
                <span className="vl-gr__source-k">From a validation</span>
                <span className="vl-gr__source-n">{source.startup_name?.trim() || source.title || source.idea}</span>
              </span>
              <span className="vl-gr__source-go">
                Open report <ArrowRight size={14} />
              </span>
            </a>
          )}

          {readyMatches.length > 0 && (
            <div className="vl-gr__block">
              <h3 className="vl-gr__block-title">Apply now</h3>
              <ol className="vl-gr__list">
                {readyMatches.map((match, i) => (
                  <li key={match.scheme.id}>
                    <MatchRow match={match} index={i + 1} />
                  </li>
                ))}
              </ol>
            </div>
          )}

          {laterMatches.length > 0 && (
            <LaterBlock matches={laterMatches} defaultOpen={readyMatches.length === 0} />
          )}

          {sections.length > 0 && (
            <div className="vl-gr__block">
              <h3 className="vl-gr__block-title">Why these schemes</h3>
              <div className="vl-gr__brief">
                {sections.map((part, i) => (
                  <article key={i} className="vl-gr__section">
                    {part.title && <h4 className="vl-gr__section-title">{part.title}</h4>}
                    <GrantMarkdown text={part.body} />
                  </article>
                ))}
              </div>
            </div>
          )}

          {cards.length === 0 && extraLinks.length > 0 && (
            <div className="vl-gr__block">
              <h3 className="vl-gr__block-title">Official pages</h3>
              <ul className="vl-gr__links">
                {extraLinks.map(link => (
                  <li key={link.href}>
                    <a href={link.href} target="_blank" rel="noreferrer">
                      <span>{link.label}</span>
                      <ArrowUpRight size={14} />
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {empty && (
            <p className="vl-gr__empty">Try a broader sector, or add more detail in the venture description.</p>
          )}
        </>
      )}
    </section>
  );
}

function LaterBlock({ matches, defaultOpen }: { matches: GrantMatch[]; defaultOpen: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="vl-gr__block vl-gr__block--later">
      <button
        type="button"
        className="vl-gr__later-toggle"
        aria-expanded={open}
        onClick={() => setOpen(v => !v)}
      >
        <span>
          <span className="vl-gr__block-title">Later</span>
          <span className="vl-gr__later-count">{matches.length} {matches.length === 1 ? 'scheme' : 'schemes'} to revisit</span>
        </span>
        <ChevronDown size={18} className={`vl-gr__chev ${open ? 'is-open' : ''}`} />
      </button>
      {open && (
        <ol className="vl-gr__list vl-gr__list--later">
          {matches.map((match, i) => (
            <li key={match.scheme.id}>
              <MatchRow match={match} index={i + 1} quiet />
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function MatchRow({ match, index, quiet }: { match: GrantMatch; index: number; quiet?: boolean }) {
  const resolved = resolveSchemeHref(match.scheme.name, match.scheme.href);
  const href = isHttpUrl(resolved) ? resolved : null;
  const later = match.status === 'later' || quiet;
  const step = match.scheme.kind === 'step';
  const action = later ? 'Read official page' : step ? 'Do this first' : 'Apply on official site';

  return (
    <article className={`vl-gr-match${later ? ' is-later' : ''}${step && !later ? ' is-step' : ''}`}>
      <span className="vl-gr-match__n" aria-hidden>{String(index).padStart(2, '0')}</span>
      <div className="vl-gr-match__body">
        <div className="vl-gr-match__top">
          <div>
            {match.scheme.provider && <p className="vl-gr-match__provider">{match.scheme.provider}</p>}
            <h4 className="vl-gr-match__name">{match.scheme.name}</h4>
          </div>
          <span className="vl-gr-match__tag">
            {later ? 'Later' : step ? 'Do first' : 'Ready'}
          </span>
        </div>
        {match.scheme.summary && <p className="vl-gr-match__summary">{match.scheme.summary}</p>}
        {match.why && <p className="vl-gr-match__why">{match.why}</p>}
        {href ? (
          <a href={href} target="_blank" rel="noreferrer" className={later ? 'vl-gr-match__ghost' : 'vl-gr-match__cta'}>
            {action} <ArrowUpRight size={14} />
          </a>
        ) : (
          <p className="vl-gr-match__missing">No apply link came back. Check the write-up below.</p>
        )}
      </div>
    </article>
  );
}

function GrantMarkdown({ text }: { text: string }) {
  if (!text) return null;
  return (
    <div className="vl-gr-md">
      <ReactMarkdown
        components={{
          h1: ({ children }) => <h5>{children}</h5>,
          h2: ({ children }) => <h5>{children}</h5>,
          h3: ({ children }) => <h5>{children}</h5>,
          h4: ({ children }) => <h5>{children}</h5>,
          a: ({ href, children }) => (
            isHttpUrl(href) ? (
              <a href={href} target="_blank" rel="noreferrer">
                {children}
                <ArrowUpRight size={12} />
              </a>
            ) : <span>{children}</span>
          ),
        }}
      >
        {linkifyMarkdown(text)}
      </ReactMarkdown>
    </div>
  );
}

function summaryLine(ready: number, later: number) {
  const readyBit = ready === 0
    ? 'Nothing to apply for yet'
    : `${ready} ${ready === 1 ? 'scheme' : 'schemes'} ready to apply`;
  if (later === 0) return `${readyBit}.`;
  return `${readyBit}. ${later} to keep for later.`;
}

function briefingSections(text: string): { title: string; body: string }[] {
  const clean = prepareGrantReport(text);
  if (!clean) return [];

  const headed = clean.split(/(?=^#{1,3}\s+\S)/m).map(chunk => chunk.trim()).filter(Boolean);
  if (headed.length > 1 || /^#{1,3}\s+\S/.test(clean)) {
    return headed.map(chunk => {
      const lines = chunk.split('\n');
      const heading = lines[0].match(/^#{1,3}\s+(.+)$/);
      if (heading) {
        return {
          title: heading[1].replace(/\*\*/g, '').trim(),
          body: lines.slice(1).join('\n').trim(),
        };
      }
      return { title: '', body: chunk };
    }).filter(part => part.title || part.body);
  }

  return clean
    .split(/\n\s*(?:---|\*\*\*)\s*\n/)
    .map(part => part.trim())
    .filter(Boolean)
    .map(body => ({ title: '', body }));
}
