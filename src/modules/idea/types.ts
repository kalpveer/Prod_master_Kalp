export interface IdeaAnswers {
  startupName: string;
  idea: string;
  audience: string;
  different: string;
  stage: string;
  /** Only asked when stage is Generating revenue. */
  revenue: string;
}

export type ReportStatus = 'running' | 'done' | 'failed';

/** Row shape used by the history list (never includes the markdown). */
export interface IdeaReportSummary {
  id: string;
  created_at: string;
  status: ReportStatus;
  title: string | null;
  verdict: string | null;
  iq: number | null;
  stage: string;
  startup_name: string;
  idea: string;
  deck_name: string | null;
  error: string | null;
}

export interface IdeaReport extends IdeaReportSummary {
  audience: string;
  different: string;
  revenue: string | null;
  deck_path: string | null;
  markdown: string | null;
  share_id: string | null;
}

export const STAGES = [
  { label: 'Just an idea', hint: 'Nothing built yet' },
  { label: 'Researching & validating', hint: 'Talking to people, testing demand' },
  { label: 'Building a prototype', hint: 'Making a first version' },
  { label: 'Early users', hint: 'A few people are using it' },
  { label: 'Generating revenue', hint: 'Customers are paying' },
] as const;

export const REVENUE_STAGE = 'Generating revenue';

/** Free validations saved on the account. Keep in sync with FREE_LIMIT in supabase/functions/idea-generate. */
export const FREE_IDEA_LIMIT = 3;

/** Generous caps for the Validate form. Keep in sync with idea-generate. */
export const IDEA_WORD_LIMITS = {
  idea: 300,
  audience: 100,
  different: 150,
  revenue: 40,
} as const;

export function wordCount(text: string) {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

export function clipWords(text: string, max: number) {
  if (wordCount(text) <= max) return text;
  return text.trim().split(/\s+/).slice(0, max).join(' ');
}

// Must match the idea-generate function and the storage bucket limits.
export const DECK_MAX_BYTES = 10 * 1024 * 1024;
/** A run that has been "running" longer than this is treated as dead (the server uses the same cutoff). */
export const STALE_RUN_MS = 7 * 60 * 1000;
