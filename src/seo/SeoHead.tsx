import { useEffect } from 'react';
import { applySeo, trackPageView } from './applySeo';
import { resolveSeo } from './catalog';

export default function SeoHead({ path }: { path: string }) {
  useEffect(() => {
    const page = resolveSeo(path);
    applySeo(page);
    trackPageView(page);
  }, [path]);
  return null;
}
