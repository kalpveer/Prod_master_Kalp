import ToolStory from './venture/ToolStory';
import VentureLabLogo from './venture/VentureLabLogo';
import { useVentureTheme } from './venture/theme';

interface Props {
  kind: 'idea' | 'grants';
  ctaLabel: string;
  onEnter: () => void;
}

/** The story is the landing. The first section is the hero. */
export default function ToolLanding({ kind, ctaLabel, onEnter }: Props) {
  const { theme } = useVentureTheme();

  return (
    <div className="vl-ls-page">
      <header className="vl-ls-bar">
        <VentureLabLogo
          href="/"
          surface={theme === 'dark' ? 'dark' : 'light'}
          imgClassName="vl-ls-bar__logo"
        />
        <button type="button" className="vl-ls-bar__enter" onClick={onEnter}>
          {ctaLabel}
        </button>
      </header>
      <ToolStory kind={kind} onCta={onEnter} />
    </div>
  );
}
