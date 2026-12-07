'use client';
/** Shared pieces of the Foresight-L console: data access, polling, verdict badges and the small chart kit. */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Verdict } from '@/lib/foresight/console/types';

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
  const busy = useRef(false);
  const tries = useRef(0);
  const load = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      setData(await api<T>(op, { query: JSON.parse(key) }));
      setError(null);
      setUpdated(Date.now());
      tries.current = 0;
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError(String(e), 0);
      if (err.status === 429 && tries.current < 5) {
        tries.current++;
        setTimeout(() => void loadRef.current(), 800 * 2 ** tries.current);
      } else setError(err);
    } finally {
      busy.current = false;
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

/** One line over time (e.g. p95 server latency), gaps where there is no data. */
export function LineChart({ points, label, unit = 'ms', height = 140 }: { points: Array<{ t: number; v: number | null }>; label: string; unit?: string; height?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 720;
  const H = height;
  const pad = { l: 44, r: 8, t: 10, b: 20 };
  const vals = points.map((p) => p.v).filter((v): v is number => v != null);
  const nice = niceMax(Math.max(1, ...vals));
  const x = (i: number) => pad.l + ((W - pad.l - pad.r) * i) / Math.max(1, points.length - 1);
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / nice);
  const segs: string[] = [];
  let cur = '';
  points.forEach((p, i) => {
    if (p.v == null) {
      if (cur) segs.push(cur);
      cur = '';
    } else cur += `${cur ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`;
  });
  if (cur) segs.push(cur);
  const hv = hover !== null ? points[hover] : null;
  return (
    <div className="fc-chart">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={label}
        onMouseMove={(e) => {
          const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          const i = Math.round((((e.clientX - r.left) / r.width) * W - pad.l) / ((W - pad.l - pad.r) / Math.max(1, points.length - 1)));
          setHover(Math.min(points.length - 1, Math.max(0, i)));
        }}
        onMouseLeave={() => setHover(null)}
      >
        {[0, nice / 2, nice].map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} className="fc-grid" />
            <text x={pad.l - 6} y={y(t) + 3} className="fc-axis" textAnchor="end">
              {unit === 'ms' ? ms(t) : compact(t)}
            </text>
          </g>
        ))}
        {segs.map((d, i) => (
          <path key={i} d={d} className="fc-line" />
        ))}
        {points.map((p, i) => (p.v != null && (segs.length > 1 || vals.length < 3) ? <circle key={i} cx={x(i)} cy={y(p.v)} r={2.5} className="fc-dot" /> : null))}
        {hv && hv.v != null ? (
          <>
            <line x1={x(hover!)} x2={x(hover!)} y1={pad.t} y2={H - pad.b} className="fc-cross" />
            <circle cx={x(hover!)} cy={y(hv.v)} r={4} className="fc-dot fc-dot--on" />
          </>
        ) : null}
      </svg>
      {hv ? (
        <div className="fc-tip" style={{ left: `${(100 * x(hover!)) / W}%` }}>
          <b>{new Date(hv.t * 1000).toLocaleString('en-GB', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' })}</b>
          <span>
            {label} <b>{hv.v == null ? 'no calls' : unit === 'ms' ? ms(hv.v) : fmt(hv.v)}</b>
          </span>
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
