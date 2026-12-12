import { useEffect, useState } from 'react';
import { grantsHref, ideaHref, markWorkspaceOpen, type VentureTool } from './landingGate';

const tools = [
  { id: 'idea' as const, href: () => ideaHref(), name: 'Validate' },
  { id: 'grants' as const, href: () => grantsHref(), name: 'Grants' },
];

const LAST_TOOL = 'productica.tool.switch';

function readLast(): VentureTool | null {
  try {
    const value = sessionStorage.getItem(LAST_TOOL);
    return value === 'idea' || value === 'grants' ? value : null;
  } catch {
    return null;
  }
}

function writeLast(tool: VentureTool) {
  try {
    sessionStorage.setItem(LAST_TOOL, tool);
  } catch {
    /* private mode */
  }
}

export default function ToolSwitch({ active, idle }: { active: VentureTool; idle?: boolean }) {
  const [pill, setPill] = useState<VentureTool>(() => (idle ? active : readLast() || active));

  useEffect(() => {
    if (idle) {
      setPill(active);
      return;
    }
    writeLast(active);
    let inner = 0;
    const outer = window.requestAnimationFrame(() => {
      inner = window.requestAnimationFrame(() => setPill(active));
    });
    return () => {
      window.cancelAnimationFrame(outer);
      window.cancelAnimationFrame(inner);
    };
  }, [active, idle]);

  return (
    <nav className={`vl-switch${idle ? ' is-idle' : ''}`} aria-label="Choose a tool">
      <span className={`vl-switch__pill${pill === 'grants' && !idle ? ' is-right' : ''}`} aria-hidden />
      {tools.map(tool => {
        const on = !idle && active === tool.id;
        return (
          <a
            key={tool.id}
            href={tool.href()}
            onClick={markWorkspaceOpen}
            aria-current={on ? 'page' : undefined}
            className={`vl-switch__item${on ? ' is-on' : ''}`}
          >
            <span className="vl-switch__name">{tool.name}</span>
          </a>
        );
      })}
    </nav>
  );
}
