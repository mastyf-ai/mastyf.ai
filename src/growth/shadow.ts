/**
 * `mastyf-ai shadow on|off|status`: Protocol X shadow verdicts. When on, mastyf.ai has Protocol X
 * judge the calls this machine already uploads (redacted, already allowed) and reports what it would
 * have stopped. Nothing new leaves the machine and nothing is ever blocked by it.
 */
import { cloudFetch, type CloudLink } from './cloud.js';

export interface ShadowCatch {
  eventId: string;
  occurredAt: string;
  agent: string | null;
  server: string;
  tool: string;
  snippet: string | null;
  confidence: number;
}

/** A call Foresight-L would have blocked or held, judged on the redacted summary. */
export interface ForesightCatch {
  eventId: string;
  occurredAt: string;
  agent: string | null;
  server: string;
  tool: string;
  snippet: string | null;
  verdict: 'block' | 'review';
  risk: string;
  reasons: string[];
}

/** Foresight-L shadow verdicts (free workspaces; paid plans run Foresight-L itself). */
export interface ForesightShadow {
  applies: boolean;
  cap: number;
  used: number;
  judged: number;
  wouldBlockTotal: number;
  wouldReviewTotal: number;
  catches: ForesightCatch[];
}

export interface ShadowStatus {
  enabled: boolean;
  model: 'available' | 'unavailable';
  plan: 'free' | 'paid';
  month: string;
  cap: number | null;
  used: number;
  windowDays: number;
  judged: number;
  wouldBlock: ShadowCatch[];
  wouldBlockTotal: number;
  pending: number;
  detailsUrl: string;
  /** Absent from older servers. */
  foresight?: ForesightShadow | null;
}

export function setShadow(link: CloudLink, on: boolean, fetchImpl?: typeof fetch) {
  return cloudFetch<{ enabled: boolean }>(link, '/api/v1/shadow', { method: on ? 'POST' : 'DELETE', auth: true, fetchImpl });
}

export function shadowStatus(link: CloudLink, fetchImpl?: typeof fetch) {
  return cloudFetch<ShadowStatus>(link, '/api/v1/shadow', { auth: true, timeoutMs: 30_000, fetchImpl });
}

/** The lines `shadow status` prints (and the weekly report reuses). */
export function describeShadow(s: ShadowStatus): string[] {
  if (!s.enabled) return ['Shadow verdicts are off. Turn on with: mastyf-ai shadow on'];
  const lines: string[] = [];
  if (s.model === 'unavailable') lines.push('Protocol X is not reachable right now; verdicts resume when it is.');
  lines.push(
    `Last ${s.windowDays} days: Protocol X judged ${s.judged} call${s.judged === 1 ? '' : 's'} your rules allowed` +
      ` and would have stopped ${s.wouldBlockTotal}.` +
      (s.pending ? ` ${s.pending} not judged yet.` : ''),
  );
  for (const c of s.wouldBlock.slice(0, 10)) {
    lines.push(`  • ${c.tool} on ${c.server}${c.agent ? ` (${c.agent})` : ''}, ${new Date(c.occurredAt).toLocaleString()} — ${Math.round(c.confidence * 100)}% sure`);
  }
  if (s.cap != null) lines.push(`Free allowance: ${s.used} of ${s.cap} judgements used in ${s.month}.`);
  lines.push(...describeForesightShadow(s.foresight));
  lines.push(`What each call sent: ${s.detailsUrl}`);
  return lines;
}

/** Foresight-L's part of `shadow status`; empty when it does not apply (paid plans, older servers). */
export function describeForesightShadow(f: ForesightShadow | null | undefined): string[] {
  if (!f?.applies) return [];
  const lines = [
    '',
    `Foresight-L (judged on redacted summaries, with the session's earlier calls): ${f.judged} call${f.judged === 1 ? '' : 's'} judged,` +
      ` would have blocked ${f.wouldBlockTotal} and held ${f.wouldReviewTotal} for review.`,
  ];
  for (const c of f.catches.slice(0, 10)) {
    const why = c.reasons.length ? ` — ${c.reasons.slice(0, 2).join('; ')}` : '';
    lines.push(`  • ${c.verdict === 'block' ? 'Block' : 'Hold'}: ${c.tool} on ${c.server}${c.agent ? ` (${c.agent})` : ''}, ${new Date(c.occurredAt).toLocaleString()}${why}`);
  }
  lines.push(`Foresight-L free allowance: ${f.used} of ${f.cap} verdicts this month.`);
  if (f.wouldBlockTotal > 0) lines.push('Tip: Developer Pro runs Foresight-L before each call and blocks these: https://www.mastyf.ai/pricing');
  return lines;
}
