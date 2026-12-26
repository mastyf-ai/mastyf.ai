'use client';
/** Shared pieces of the Foresight-L console: data access, polling, verdict badges and the small chart kit. */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Stats, StatsPoint, Verdict } from '@/lib/foresight/console/types';

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export async function api<T>(op: string, opts: { query?: Record<string, string | number>; method?: 'GET' | 'POST' | 'PUT'; body?: unknown } = {}): Promise<T> {
  const qs = opts.query ? `?${new URLSearchParams(Object.entries(opts.query).map(([k, v]) => [k, String(v)]))}` : '';
  const res = await fetch(`/api/dashboard/foresight/${op}${qs}`, {
    method: opts.method ?? 'GET',
    headers: opts.body !== undefined ? { 'content-type': 'application/json' } : undefined,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    cache: 'no-store',
  });
  const j = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok) throw new ApiError(j?.error ?? `Request failed (${res.status})`, res.status);
  return j as T;
}

/** Fetches now and every `everyMs` while the tab is visible; `live=false` pauses it. */
export function usePoll<T>(op: string, query: Record<string, string | number> | undefined, everyMs: number, live = true) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [updated, setUpdated] = useState<number | null>(null);
  const key = JSON.stringify(query ?? {});
  // The query in flight. A new query (another time range) starts at once, and the old answer is dropped.
  const busy = useRef<string | null>(null);
  const latest = useRef(key);
  latest.current = key;
  const tries = useRef(0);
  const load = useCallback(async () => {
    if (busy.current === key) return;
    busy.current = key;
    try {
      const fresh = await api<T>(op, { query: JSON.parse(key) });
      if (latest.current !== key) return;
      setData(fresh);
      setError(null);
      setUpdated(Date.now());
      tries.current = 0;
    } catch (e) {
      if (latest.current !== key) return;
      const err = e instanceof ApiError ? e : new ApiError(String(e), 0);
      if (err.status === 429 && tries.current < 5) {
        tries.current++;
        setTimeout(() => void loadRef.current(), 800 * 2 ** tries.current);
      } else setError(err);
    } finally {
      if (busy.current === key) busy.current = null;
    }
  }, [op, key]);
  const loadRef = useRef(load);
  loadRef.current = load;
  useEffect(() => {
    void load();
    if (!live || everyMs <= 0) return;
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, everyMs);
    return () => clearInterval(id);
  }, [load, everyMs, live]);
  return { data, error, updated, reload: load };
}

export const VERDICT_LABEL: Record<Verdict, string> = { allow: 'Allowed', review: 'Held for review', block: 'Blocked' };
const SHORT: Record<Verdict, string> = { allow: 'Allow', review: 'Hold', block: 'Block' };
export const VERDICT_COLOR: Record<Verdict, string> = { allow: 'var(--ok)', review: 'var(--warn)', block: 'var(--critical)' };

export function VerdictBadge({ v, shadow }: { v: Verdict; shadow?: boolean }) {
  const cls = v === 'allow' ? 'verdict--allow' : v === 'block' ? 'verdict--block' : 'verdict--flag';
  return (
    <span className={`verdict ${cls}`} title={shadow && v !== 'allow' ? `${VERDICT_LABEL[v]} in enforce mode; shadow mode let it run` : VERDICT_LABEL[v]}>
      {SHORT[v]}
      {shadow && v !== 'allow' ? <span className="fc-would">would</span> : null}
    </span>
  );
}

export function Live({ updated, error, paused }: { updated: number | null; error?: ApiError | null; paused?: boolean }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(id);
  }, []);
  const age = updated ? Math.max(0, Math.round((Date.now() - updated) / 1000)) : null;
  return (
    <span className={`fc-live ${error ? 'is-err' : paused ? 'is-paused' : ''}`} role="status">
      <i aria-hidden="true" />
      {error ? 'Not updating' : paused ? 'Paused' : age === null ? 'Connecting' : age < 3 ? 'Live' : `Updated ${age}s ago`}
    </span>
  );
}

export function ErrorNote({ error }: { error: ApiError | null }) {
  if (!error) return null;
  return <p className={`notice ${error.status === 501 ? '' : 'notice--warn'}`}>{error.message}</p>;
}

export function Tile({ label, value, note, tone }: { label: string; value: ReactNode; note?: ReactNode; tone?: 'ok' | 'warn' | 'critical' }) {
  return (
    <div className={`metric fc-tile ${tone ? `fc-tile--${tone}` : ''}`}>
      <span className="metric__label">{label}</span>
      <span className="metric__value">{value}</span>
      {note ? <span className="metric__note">{note}</span> : null}
    </div>
  );
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: Array<{ v: T; label: string }>; onChange: (v: T) => void; label: string }) {
  return (
    <div className="fc-seg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.v} type="button" role="radio" aria-checked={value === o.v} className={value === o.v ? 'is-on' : ''} onClick={() => onChange(o.v)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export const fmt = (n: number | null | undefined) => (n == null ? '—' : n.toLocaleString('en-US'));
export const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(a / b < 0.1 ? 1 : 0)}%` : '—');
export const ms = (n: number | null | undefined) => (n == null ? '—' : n >= 1000 ? `${(n / 1000).toFixed(2)} s` : `${Math.round(n)} ms`);
export function when(iso: string) {
  const d = new Date(iso);
  const s = (Date.now() - d.getTime()) / 1000;
  if (s < 60) return `${Math.max(0, Math.round(s))}s ago`;
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}
export const short = (h: string | undefined, n = 10) => (h ? `${h.slice(0, n)}…` : '—');

function Legend({ items }: { items: Array<{ label: string; color: string }> }) {
  return (
    <div className="fc-legend">
      {items.map((i) => (
        <span key={i.label}>
          <i style={{ background: i.color }} aria-hidden="true" />
          {i.label}
        </span>
      ))}
    </div>
  );
}

/** Stacked columns over time: allowed / held / blocked, with a hover readout. */
export function StackedBars({
  series,
  stepS,
  height = 180,
}: {
  series: Array<{ t: number; allow: number; review: number; block: number }>;
  stepS: number;
  height?: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 720;
  const H = height;
  const pad = { l: 36, r: 8, t: 8, b: 22 };
  const max = Math.max(1, ...series.map((s) => s.allow + s.review + s.block));
  const nice = niceMax(max);
  const bw = (W - pad.l - pad.r) / Math.max(1, series.length);
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / nice);
  const ticks = [0, nice / 2, nice];
  const label = (t: number) => {
    const d = new Date(t * 1000);
    return stepS >= 86400 / 2 ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  };
  const hv = hover !== null ? series[hover] : null;
  return (
    <div className="fc-chart">
      <Legend items={(['allow', 'review', 'block'] as Verdict[]).map((v) => ({ label: VERDICT_LABEL[v], color: VERDICT_COLOR[v] }))} />
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Decisions over time by verdict" onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} className="fc-grid" />
            <text x={pad.l - 6} y={y(t) + 3} className="fc-axis" textAnchor="end">
              {compact(t)}
            </text>
          </g>
        ))}
        {series.map((s, i) => {
          const x = pad.l + i * bw;
          let acc = 0;
          return (
            <g key={s.t} onMouseEnter={() => setHover(i)}>
              <rect x={x} y={pad.t} width={bw} height={H - pad.t - pad.b} fill="transparent" />
              {(['allow', 'review', 'block'] as Verdict[]).map((v) => {
                const n = s[v];
                if (!n) return null;
                const y0 = y(acc);
                acc += n;
                const y1 = y(acc);
                return <rect key={v} x={x + 1} width={Math.max(1, bw - 2)} y={y1} height={Math.max(1, y0 - y1 - (acc > n ? 1 : 0))} fill={VERDICT_COLOR[v]} rx={bw > 8 ? 2 : 0} opacity={hover === null || hover === i ? 1 : 0.45} />;
              })}
            </g>
          );
        })}
        {[0, Math.floor(series.length / 2), series.length - 1].filter((i, k, a) => series[i] && a.indexOf(i) === k).map((i) => (
          <text key={i} x={pad.l + i * bw + bw / 2} y={H - 6} className="fc-axis" textAnchor={i === 0 ? 'start' : i === series.length - 1 ? 'end' : 'middle'}>
            {label(series[i].t)}
          </text>
        ))}
      </svg>
      {hv ? (
        <div className="fc-tip" style={{ left: `${(100 * (pad.l + (hover! + 0.5) * bw)) / W}%` }}>
          <b>{label(hv.t)}</b>
          {(['block', 'review', 'allow'] as Verdict[]).map((v) => (
            <span key={v}>
              <i style={{ background: VERDICT_COLOR[v] }} />
              {VERDICT_LABEL[v]} <b>{fmt(hv[v])}</b>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

const PCTS = [
  { k: 'p50', color: 'var(--fc-p50)', what: 'half of calls are faster' },
  { k: 'p95', color: 'var(--fc-p95)', what: '95% are faster' },
  { k: 'p99', color: 'var(--fc-p99)', what: '99% are faster' },
] as const;

/**
 * Decision time over time. Percentiles the API sends per column are lines; the others are drawn as one level
 * for the whole range, dashed and labelled as such. Every column with calls gets a dot, and quiet stretches
 * are bridged by a faint line, so a handful of calls still reads as a chart.
 */
export function LatencyChart({ series, overall, height = 300 }: { series: StatsPoint[]; overall: Stats['latency_ms']; height?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 540;
  const H = height;
  const pad = { l: 50, r: 108, t: 12, b: 22 };
  const rows = PCTS.map((p) => {
    const values = series.map((s) => s[`${p.k}_ms`] ?? null);
    return { ...p, values, line: values.some((v) => v != null), level: overall[p.k] };
  });
  // A line's label is its newest column; next to whole-range levels it has to say so.
  const mixed = rows.some((r) => !r.line);
  const drawn = rows.flatMap((r) => (r.line ? r.values : [r.level])).filter((v): v is number => v != null);
  if (!drawn.length) return <p className="dim fc-empty">No calls in this time range, so there is no decision time to show.</p>;
  const nice = niceMax(Math.max(1, ...drawn));
  const x = (i: number) => pad.l + ((W - pad.l - pad.r) * i) / Math.max(1, series.length - 1);
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / nice);
  const time = (t: number) => new Date(t * 1000).toLocaleString('en-GB', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' });
  // Labels at the right edge: pushed apart when two levels sit close together.
  const labels = rows
    .map((r) => ({ k: r.k, line: r.line, v: r.line ? (r.values.filter((v) => v != null).at(-1) as number) : r.level }))
    .filter((l): l is { k: typeof l.k; line: boolean; v: number } => l.v != null)
    .sort((a, b) => b.v - a.v)
    .map((l) => ({ ...l, at: y(l.v) }));
  labels.forEach((l, i) => {
    if (i) l.at = Math.max(l.at, labels[i - 1].at + 14);
  });
  const over = Math.max(0, (labels.at(-1)?.at ?? 0) - (H - pad.b));
  const hv = hover !== null ? series[hover] : null;
  return (
    <div className="fc-chart">
      <div className="fc-legend">
        {rows.map((r) => (
          <span key={r.k} title={r.what}>
            <i className={r.line ? 'fc-key' : 'fc-key fc-key--dash'} style={{ color: r.color }} aria-hidden="true" />
            {r.k}
            {r.line ? '' : ' (whole range)'}
          </span>
        ))}
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Decision time in the selected range: ${rows.map((r) => `${r.k} ${ms(r.level)}`).join(', ')}`}
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const i = Math.round((((e.clientX - r.left) / r.width) * W - pad.l) / ((W - pad.l - pad.r) / Math.max(1, series.length - 1)));
          setHover(Math.min(series.length - 1, Math.max(0, i)));
        }}
        onMouseLeave={() => setHover(null)}
      >
        {[0, nice / 2, nice].map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} className="fc-grid" />
            <text x={pad.l - 6} y={y(t) + 3} className="fc-axis" textAnchor="end">
              {ms(t)}
            </text>
          </g>
        ))}
        {rows.map((r) => {
          if (!r.line) return r.level == null ? null : <line key={r.k} x1={pad.l} x2={W - pad.r} y1={y(r.level)} y2={y(r.level)} stroke={r.color} className="fc-level" />;
          const pts = r.values.flatMap((v, i) => (v == null ? [] : [{ i, v }]));
          return (
            <g key={r.k} style={{ color: r.color }}>
              {pts.slice(1).map((p, n) => {
                const q = pts[n];
                return <line key={p.i} x1={x(q.i)} y1={y(q.v)} x2={x(p.i)} y2={y(p.v)} className={p.i - q.i > 1 ? 'fc-lat fc-lat--gap' : 'fc-lat'} />;
              })}
              {pts.length <= 30 || hover !== null ? pts.filter((p) => pts.length <= 30 || p.i === hover).map((p) => <circle key={p.i} cx={x(p.i)} cy={y(p.v)} r={p.i === hover ? 5.5 : 4} className="fc-lat__dot" />) : null}
            </g>
          );
        })}
        {hv ? <line x1={x(hover!)} x2={x(hover!)} y1={pad.t} y2={H - pad.b} className="fc-cross" /> : null}
        {labels.map((l) => (
          <text key={l.k} x={W - pad.r + 8} y={l.at - over + 4} className="fc-lat__label">
            {l.k} {mixed && l.line ? 'latest ' : ''}
            {ms(l.v)}
          </text>
        ))}
        {[0, series.length - 1].filter((i, n, a) => series[i] && a.indexOf(i) === n).map((i) => (
          <text key={i} x={x(i)} y={H - 6} className="fc-axis" textAnchor={i === 0 ? 'start' : 'end'}>
            {time(series[i].t)}
          </text>
        ))}
      </svg>
      {hv ? (
        <div className="fc-tip" style={{ left: `${(100 * x(hover!)) / W}%` }}>
          <b>{time(hv.t)}</b>
          {rows.map((r) => (
            <span key={r.k}>
              <i style={{ background: r.color }} />
              {r.line ? r.k : `${r.k}, whole range`} <b>{r.line ? (r.values[hover!] == null ? 'no calls' : ms(r.values[hover!])) : ms(r.level)}</b>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** Ranked horizontal bars split by verdict. */
export function BarList({
  rows,
  empty,
  mono,
  onPick,
  max = 8,
}: {
  rows: Array<{ key: string; n: number; byVerdict: Record<Verdict, number> }>;
  empty: string;
  mono?: boolean;
  onPick?: (key: string) => void;
  max?: number;
}) {
  if (!rows.length) return <p className="dim fc-empty">{empty}</p>;
  const top = rows.slice(0, max);
  const m = Math.max(...top.map((r) => r.n));
  return (
    <ul className="fc-bars">
      {top.map((r) => (
        <li key={r.key} title={`${r.key}: ${r.byVerdict.block} blocked, ${r.byVerdict.review} held, ${r.byVerdict.allow} allowed`}>
          <button type="button" disabled={!onPick} onClick={() => onPick?.(r.key)}>
            <span className={`fc-bars__k ${mono ? 'mono' : ''}`}>{r.key || '—'}</span>
            <span className="fc-bars__track" style={{ width: `${(100 * r.n) / m}%` }}>
              {(['block', 'review', 'allow'] as Verdict[]).map((v) => (r.byVerdict[v] ? <i key={v} style={{ flexGrow: r.byVerdict[v], background: VERDICT_COLOR[v] }} /> : null))}
            </span>
            <span className="fc-bars__n">{fmt(r.n)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Weekday × hour grid, one hue light→dark. */
export function Heatmap({ grid, label }: { grid: number[][]; label: string }) {
  const max = Math.max(1, ...grid.flat());
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  return (
    <div className="fc-heat" role="img" aria-label={label}>
      <span />
      {Array.from({ length: 24 }, (_, h) => (
        <span key={h} className="fc-axis">
          {h % 6 === 0 ? String(h).padStart(2, '0') : ''}
        </span>
      ))}
      {grid.map((row, d) => (
        <FragmentRow key={d} day={days[d]} row={row} max={max} />
      ))}
    </div>
  );
}
function FragmentRow({ day, row, max }: { day: string; row: number[]; max: number }) {
  return (
    <>
      <span className="fc-axis">{day}</span>
      {row.map((n, h) => (
        <i key={h} title={`${day} ${String(h).padStart(2, '0')}:00 — ${n} held or blocked`} style={{ opacity: n ? 0.18 + (0.82 * n) / max : 1, background: n ? 'var(--critical)' : 'var(--fc-cell)' }} />
      ))}
    </>
  );
}

export function niceMax(v: number) {
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}
export function compact(n: number) {
  return n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${+(n / 1e3).toFixed(1)}k` : String(+n.toFixed(1));
}

export function useDebounced<T>(v: T, msDelay = 300) {
  const [d, setD] = useState(v);
  useEffect(() => {
    const id = setTimeout(() => setD(v), msDelay);
    return () => clearTimeout(id);
  }, [v, msDelay]);
  return d;
}

export function useMemoReceipts<T>(f: () => T, deps: unknown[]) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(f, deps);
}

export function download(name: string, text: string, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

let pkPromise: Promise<import('@/lib/foresight/console/types').PublicKey> | null = null;
/** Mastyf's receipt-signing public key, fetched once per page. */
export function publicKey() {
  pkPromise ??= api<import('@/lib/foresight/console/types').PublicKey>('public-key').catch((e) => {
    pkPromise = null;
    throw e;
  });
  return pkPromise;
}
