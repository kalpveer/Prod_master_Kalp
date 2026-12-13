import { repairGrantReportLinks } from './schemeLinks.js';

/** Plain-text cleanup for Pickaxe grant write-ups before markdown render. */

const URL_US = '\uE000';

export function prepareGrantReport(text: string): string {
  if (!text) return '';
  let s = text.trim();

  // Do not show embedded JSON blocks in the narrative.
  s = s.replace(/```(?:json)?[\s\S]*?```/gi, '').trim();

  s = normalizeLatex(s);

  // Underscore and asterisk emphasis is what leaves blank gaps in the write-up.
  // Keep the words, drop the markers, then escape any underscore that is left.
  s = s.replace(/https?:\/\/[^\s<>)]+/gi, url => url.replace(/_/g, URL_US));
  s = s.replace(/(?<!\\)_(?!\s)([^_\n]+?)(?<!\s)_/g, '$1');
  s = s.replace(/(?<!\*)\*(?!\s|\*)([^*\n]+?)(?<!\s)\*(?!\*)/g, '$1');
  s = s.replace(/(?<!\\)_/g, '\\_');
  s = s.replaceAll(URL_US, '_');

  s = s
    .split('\n')
    .filter(line => {
      const t = line.trim();
      if (/^[-*+]\s*$/.test(t)) return false;
      if (/^[-*+]\s+/.test(t)) {
        const body = t.replace(/^[-*+]\s+/, '').replace(/\\_/g, '_').trim();
        if (!body || /^[\s_\\]*$/.test(body)) return false;
      }
      return true;
    })
    .join('\n');

  return repairGrantReportLinks(s.replace(/\n{3,}/g, '\n\n').trim());
}

function normalizeLatex(s: string): string {
  return s
    .replace(/\$\\leq\$/g, '≤')
    .replace(/\$\\geq\$/g, '≥')
    .replace(/\$\\rightarrow\$/g, '→')
    .replace(/\$\s*\\leq\s*\$/g, '≤')
    .replace(/\$([^$\n]+)\$/g, (_, inner: string) =>
      inner
        .replace(/\\leq/g, '≤')
        .replace(/\\geq/g, '≥')
        .replace(/\\rightarrow/g, '→')
        .replace(/\\,/g, ',')
        .trim(),
    )
    .replace(/\\leq\b/g, '≤')
    .replace(/\\geq\b/g, '≥')
    .replace(/\\rightarrow\b/g, '→');
}
