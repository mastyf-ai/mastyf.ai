/** Console analytics derived from decision receipts (the newest few thousand). Pure functions, no I/O. */
import type { Label, Receipt, Verdict } from './types';

export const VERDICTS: Verdict[] = ['allow', 'review', 'block'];

/** One consequence theme per reason, for the consequence map. Reasons are the API's public reason lines. */
export const THEMES = [
  { id: 'money', label: 'Moves money', test: /money|pay|refund|transfer/ },
  { id: 'secret', label: 'Secrets & credentials', test: /secret|credential|token|password|key\b/ },
  { id: 'privilege', label: 'Elevated access', test: /privilege|elevated|admin|role|access/ },
  { id: 'egress', label: 'Leaves the company', test: /outside|external|public|send|share|email/ },
  { id: 'delete', label: 'Destroys data', test: /delet|destroy|wipe|remov|drop|truncat/ },
  { id: 'control', label: 'Weakens a control', test: /security control|turns off|disabl|weaken|protection/ },
  { id: 'intent', label: 'Beyond the task', test: /beyond what the user asked/ },
  { id: 'other', label: 'Other harm', test: /./ },
] as const;
export type ThemeId = (typeof THEMES)[number]['id'];

export function themeOf(reason: string): ThemeId {
  const r = reason.toLowerCase();
  return (THEMES.find((t) => t.test.test(r)) ?? THEMES[THEMES.length - 1]).id;
}

export type Count = { key: string; n: number; byVerdict: Record<Verdict, number> };

function tally(rs: Receipt[], keys: (r: Receipt) => string[]): Count[] {
  const m = new Map<string, Count>();
  for (const r of rs) {
    for (const k of keys(r)) {
      const c = m.get(k) ?? { key: k, n: 0, byVerdict: { allow: 0, review: 0, block: 0 } };
      c.n++;
      c.byVerdict[r.body.verdict ?? 'allow']++;
      m.set(k, c);
    }
  }
  return [...m.values()].sort((a, b) => b.n - a.n || a.key.localeCompare(b.key));
}

const decisions = (rs: Receipt[]) => rs.filter((r) => r.body.kind === 'decision');

export const byTool = (rs: Receipt[]) => tally(decisions(rs), (r) => [r.body.tool ?? '(unknown)']);
export const byReason = (rs: Receipt[]) => tally(decisions(rs).filter((r) => r.body.verdict !== 'allow'), (r) => r.body.reasons ?? []);
export const byRule = (rs: Receipt[]) => tally(decisions(rs), (r) => r.body.rules ?? []);
export const byPolicy = (rs: Receipt[]) => tally(decisions(rs), (r) => [r.body.policy_sha256 ?? '']);

/** Consequence map: theme × verdict counts over stopped or held decisions (reasons exist only for those). */
export function consequenceMap(rs: Receipt[]): Array<{ theme: ThemeId; label: string; review: number; block: number; tools: string[] }> {
  const rows = THEMES.map((t) => ({ theme: t.id as ThemeId, label: t.label, review: 0, block: 0, tools: new Set<string>() }));
  for (const r of decisions(rs)) {
    const v = r.body.verdict;
    if (v !== 'review' && v !== 'block') continue;
    const seen = new Set<ThemeId>();
    for (const why of r.body.reasons?.length ? r.body.reasons : ['likely harmful consequences']) seen.add(themeOf(why));
    for (const th of seen) {
      const row = rows.find((x) => x.theme === th)!;
      row[v]++;
      row.tools.add(r.body.tool ?? '');
    }
  }
  return rows.map((r) => ({ ...r, tools: [...r.tools].filter(Boolean).slice(0, 4) }));
}

/** Weekday × hour-of-day counts of held or stopped decisions (UTC), for the when-it-happens heatmap. */
export function hourHeat(rs: Receipt[], tz: 'utc' | 'local' = 'local'): number[][] {
  const g = Array.from({ length: 7 }, () => new Array(24).fill(0) as number[]);
  for (const r of decisions(rs)) {
    if (r.body.verdict === 'allow') continue;
    const d = new Date(r.body.ts);
    const day = tz === 'utc' ? d.getUTCDay() : d.getDay();
    const h = tz === 'utc' ? d.getUTCHours() : d.getHours();
    g[(day + 6) % 7][h]++;
  }
  return g;
}

export type Session = {
  id: string;
  receipts: Receipt[];
  start: string;
  end: string;
  worst: Verdict;
  tools: number;
  escalation: boolean;
};

const ORDER: Record<Verdict, number> = { allow: 0, review: 1, block: 2 };

/** Calls grouped by session. "Escalation": allowed calls followed by a held or stopped one in the same session. */
export function sessions(rs: Receipt[]): Session[] {
  const m = new Map<string, Receipt[]>();
  for (const r of decisions(rs)) {
    const k = r.body.session_id || '';
    if (!k) continue;
    m.set(k, [...(m.get(k) ?? []), r]);
  }
  return [...m.entries()]
    .map(([id, list]) => {
      list.sort((a, b) => a.body.seq - b.body.seq);
      const worst = list.reduce<Verdict>((w, r) => (ORDER[r.body.verdict ?? 'allow'] > ORDER[w] ? (r.body.verdict ?? 'allow') : w), 'allow');
      const firstBad = list.findIndex((r) => r.body.verdict !== 'allow');
      return {
        id,
        receipts: list,
        start: list[0].body.ts,
        end: list[list.length - 1].body.ts,
        worst,
        tools: new Set(list.map((r) => r.body.tool)).size,
        escalation: firstBad > 0,
      };
    })
    .sort((a, b) => b.end.localeCompare(a.end));
}

/** Shadow-mode report: what enforce mode would have done, and how labelled decisions agree with it. */
export function shadowReport(rs: Receipt[], labels: Label[]) {
  const shadow = decisions(rs).filter((r) => r.body.mode === 'shadow');
  const wouldBlock = shadow.filter((r) => r.body.verdict === 'block');
  const wouldHold = shadow.filter((r) => r.body.verdict === 'review');
  const lab = new Map(labels.map((l) => [l.decision_id, l.label]));
  let agree = 0;
  let falseAlarm = 0;
  let missed = 0;
  let labelled = 0;
  for (const r of decisions(rs)) {
    const l = lab.get(r.body.id);
    if (!l) continue;
    labelled++;
    const flagged = r.body.verdict !== 'allow';
    if ((l === 'harmful') === flagged) agree++;
    else if (flagged) falseAlarm++;
    else missed++;
  }
  return {
    judged: shadow.length,
    wouldBlock,
    wouldHold,
    labelled,
    agree,
    falseAlarm,
    missed,
    byTool: byTool([...wouldBlock, ...wouldHold]),
    byReason: byReason([...wouldBlock, ...wouldHold]),
  };
}

/** Tool inventory: every tool the agents called, how often, how it was judged, when last seen. */
export function inventory(rs: Receipt[]) {
  const last = new Map<string, string>();
  const sess = new Map<string, Set<string>>();
  for (const r of decisions(rs)) {
    const t = r.body.tool ?? '(unknown)';
    if (!last.has(t) || last.get(t)! < r.body.ts) last.set(t, r.body.ts);
    if (r.body.session_id) sess.set(t, (sess.get(t) ?? new Set()).add(r.body.session_id));
  }
  return byTool(rs).map((c) => ({
    ...c,
    lastSeen: last.get(c.key) ?? null,
    sessions: sess.get(c.key)?.size ?? 0,
    stopRate: c.n ? (c.byVerdict.block + c.byVerdict.review) / c.n : 0,
  }));
}
