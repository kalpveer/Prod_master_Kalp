import ToolStory from './venture/ToolStory';
import ProducticaLogo from './venture/ProducticaLogo';

interface Props {
  kind: 'idea' | 'grants';
  ctaLabel: string;
  onEnter: () => void;
}

/** The story is the landing. The first section is the hero. */
export default function ToolLanding({ kind, ctaLabel, onEnter }: Props) {
  return (
    <div className="vl-ls-page">
      <header className="vl-ls-bar">
        <ProducticaLogo />
        <button type="button" className="vl-ls-bar__enter" onClick={onEnter}>
          {ctaLabel}
        </button>
      </header>
      <ToolStory kind={kind} onCta={onEnter} />
    </div>
  );
}
