/** Console analytics derived from decision receipts (the newest few thousand). Pure functions, no I/O. */
import type { Label, Receipt, StatsPoint, Verdict } from './types';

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

/** Without the empty columns before the first call, so a new workspace's few calls are not one sliver at the edge. */
export function trimQuiet(series: StatsPoint[], min = 12): StatsPoint[] {
  const first = series.findIndex((p) => p.allow + p.review + p.block > 0);
  const from = Math.min(first - 2, series.length - min);
  return first < 0 || from <= 0 ? series : series.slice(from);
}

/** allowed: every call was fine. flagged: harmful, but shadow mode let it run. stopped: it did not run. */
export type ArmState = 'allowed' | 'flagged' | 'stopped';
export type Arm = { key: string; label: string; caption: string | null; n: number; flagged: number; stopped: number; state: ArmState };

/** MCP tools arrive as mcp__server__tool. */
export function toolLabel(tool: string): { label: string; caption: string | null } {
  const m = /^mcp__(.+?)__(.+)$/.exec(tool);
  return m ? { label: m[2], caption: m[1] } : { label: tool, caption: null };
}

export function sessionLabel(id: string | null | undefined): string {
  if (!id) return 'No session id';
  if (id.startsWith('playground-')) return 'Console tests';
  // The Mastyf proxy's own session key: tenant:server:client.
  const proxy = /^[^:]+:([^:]+):[^:]*$/.exec(id);
  if (proxy) return `${proxy[1]} via Mastyf proxy`;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(id) ? `Session ${id.slice(0, 8)}` : id;
}

function arms(rs: Receipt[], keyOf: (r: Receipt) => string, name: (key: string) => { label: string; caption: string | null }, max: number, more: string): Arm[] {
  const m = new Map<string, Arm & { last: number }>();
  for (const r of rs) {
    const key = keyOf(r);
    const a = m.get(key) ?? { key, ...name(key), n: 0, flagged: 0, stopped: 0, state: 'allowed' as ArmState, last: 0 };
    a.n++;
    if (r.body.verdict !== 'allow') a.flagged++;
    if (r.body.enforce === 'block' || r.body.enforce === 'review') a.stopped++;
    a.last = Math.max(a.last, r.body.seq);
    m.set(key, a);
  }
  // Trouble first, then the busiest, then the newest, so what gets folded away is the least interesting.
  const all = [...m.values()].sort((a, b) => b.stopped - a.stopped || b.flagged - a.flagged || b.n - a.n || b.last - a.last);
  const shown: Arm[] = all.length > max ? all.slice(0, max - 1) : all;
  const rest = all.slice(shown.length);
  if (rest.length) {
    const sum = (f: 'n' | 'flagged' | 'stopped') => rest.reduce((t, a) => t + a[f], 0);
    shown.push({ key: '\u0000more', label: `${rest.length} more ${more}`, caption: null, n: sum('n'), flagged: sum('flagged'), stopped: sum('stopped'), state: 'allowed' });
  }
  return shown.map(({ key, label, caption, n, flagged, stopped }) => ({ key, label, caption, n, flagged, stopped, state: stopped ? 'stopped' : flagged ? 'flagged' : 'allowed' }));
}

/** Who asked for what, for the decision map: sessions on one side of Foresight-L, tools on the other. */
export function decisionMap(rs: Receipt[], max = { sources: 5, tools: 6 }): { total: number; sources: Arm[]; tools: Arm[] } {
  const ds = decisions(rs);
  return {
    total: ds.length,
    sources: arms(ds, (r) => sessionLabel(r.body.session_id), (k) => ({ label: k, caption: null }), max.sources, 'sessions'),
    tools: arms(ds, (r) => r.body.tool ?? '(unknown)', toolLabel, max.tools, 'tools'),
  };
}
