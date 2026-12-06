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
  lines.push(`What each call sent: ${s.detailsUrl}`);
  return lines;
}
