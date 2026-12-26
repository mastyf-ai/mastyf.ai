'use client';
/** The decision map: calls flow from agent sessions through Foresight-L to the tools they asked for. */
import { useEffect, useMemo, useState } from 'react';
import { decisionMap, type Arm, type ArmState } from '@/lib/foresight/console/analytics';
import type { Receipt } from '@/lib/foresight/console/types';
import { fmt } from './kit';

const W = 960;
const HUB = { x: W / 2, r: 46 };
const LEFT = 262;
const RIGHT = W - LEFT;
const GAP = 62;
const NODE = 11;
/** How far along its arm a stopped call gets. */
const STOP = 0.58;

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const plural = (n: number, one: string) => `${fmt(n)} ${one}${n === 1 ? '' : 's'}`;
const LEGEND: Array<{ state: ArmState; label: string }> = [
  { state: 'allowed', label: 'Allowed' },
  { state: 'flagged', label: 'Flagged, but ran (shadow mode)' },
  { state: 'stopped', label: 'Stopped' },
];

type Pt = { x: number; y: number };
/** An S-shaped arm that leaves and arrives level. */
const curve = (a: Pt, b: Pt) => `M${a.x},${a.y} C${(a.x + b.x) / 2},${a.y} ${(a.x + b.x) / 2},${b.y} ${b.x},${b.y}`;
function along(a: Pt, b: Pt, t: number): Pt {
  const u = 1 - t;
  const mx = (a.x + b.x) / 2;
  return {
    x: u ** 3 * a.x + 3 * u * u * t * mx + 3 * u * t * t * mx + t ** 3 * b.x,
    y: u ** 3 * a.y + 3 * u * u * t * a.y + 3 * u * t * t * b.y + t ** 3 * b.y,
  };
}

function useMotion() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const q = window.matchMedia('(prefers-reduced-motion: reduce)');
    const set = () => setOn(!q.matches);
    set();
    q.addEventListener('change', set);
    return () => q.removeEventListener('change', set);
  }, []);
  return on;
}

function note(a: Arm) {
  if (a.stopped) return `${plural(a.n, 'call')}, ${fmt(a.stopped)} stopped`;
  if (a.flagged) return `${plural(a.n, 'call')}, ${fmt(a.flagged)} flagged`;
  return plural(a.n, 'call');
}

const IDLE = {
  sources: ['Your agent'].map((label) => ({ key: label, label, caption: null, n: 0, flagged: 0, stopped: 0, state: 'allowed' as ArmState })),
  tools: ['Shell', 'Files', 'MCP tools'].map((label) => ({ key: label, label, caption: null, n: 0, flagged: 0, stopped: 0, state: 'allowed' as ArmState })),
};

export function DecisionMap({ receipts }: { receipts: Receipt[] }) {
  const motion = useMotion();
  const map = useMemo(() => decisionMap(receipts), [receipts]);
  const [focus, setFocus] = useState<string | null>(null);
  const idle = map.total === 0;
  const { sources, tools } = idle ? IDLE : map;
  const H = Math.max(sources.length, tools.length, 3) * GAP + 44;
  const hub = { x: HUB.x, y: H / 2 };
  const at = (i: number, n: number, x: number): Pt => ({ x, y: H / 2 + (i - (n - 1) / 2) * GAP });
  const busiest = Math.max(1, ...sources.map((s) => s.n), ...tools.map((t) => t.n));
  const width = (n: number) => 2 + 5 * Math.sqrt(n / busiest);
  const summary = idle
    ? 'No decisions in this time range yet.'
    : `${plural(map.total, 'decision')}. Sessions: ${sources.map((s) => `${s.label}, ${note(s)}`).join('; ')}. Tools: ${tools.map((t) => `${t.label}, ${note(t)}`).join('; ')}.`;

  return (
    <div className="fc-map" data-idle={idle}>
      <div className="fc-legend">
        {LEGEND.map((l) => (
          <span key={l.state}>
            <i className={`fc-map__key is-${l.state}`} aria-hidden="true" />
            {l.label}
          </span>
        ))}
      </div>
      <div className="fc-map__scroll">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={summary}>
          {sources.map((s, i) => {
            const p = at(i, sources.length, LEFT);
            const d = curve({ x: p.x + NODE, y: p.y }, { x: hub.x - HUB.r, y: hub.y });
            return (
              <g key={s.key} className="fc-arm" data-dim={focus !== null}>
                <title>{`${s.label}: ${note(s)}`}</title>
                <path d={d} className="fc-arm__path is-in" strokeWidth={width(s.n)} />
                {motion && !idle ? (
                  <circle r={4} className="fc-arm__pulse is-in">
                    <animateMotion dur="2.6s" begin={`${i * 0.5}s`} repeatCount="indefinite" path={d} />
                  </circle>
                ) : null}
                <circle cx={p.x} cy={p.y} r={NODE} className="fc-node" />
                <text x={p.x - 22} y={idle ? p.y + 5 : p.y - 2} textAnchor="end" className="fc-node__name">
                  {cut(s.label, 26)}
                </text>
                {idle ? null : (
                  <text x={p.x - 22} y={p.y + 15} textAnchor="end" className="fc-node__note">
                    {note(s)}
                  </text>
                )}
              </g>
            );
          })}
          {tools.map((t, i) => {
            const p = at(i, tools.length, RIGHT);
            const from = { x: hub.x + HUB.r, y: hub.y };
            const to = { x: p.x - NODE, y: p.y };
            const d = curve(from, to);
            const stop = along(from, to, STOP);
            const stopped = t.state === 'stopped';
            const all = stopped && t.stopped === t.n;
            return (
              <g key={t.key} className={`fc-arm is-${t.state}`} data-dim={focus !== null && focus !== t.key} onMouseEnter={() => setFocus(idle ? null : t.key)} onMouseLeave={() => setFocus(null)}>
                <title>{`${t.label}${t.caption ? ` (${t.caption})` : ''}: ${note(t)}`}</title>
                <path d={d} className="fc-arm__hit" />
                <path d={d} className={`fc-arm__path ${all ? 'is-unreached' : ''}`} strokeWidth={all ? 2 : width(t.n)} />
                {all ? <path d={d} pathLength={1} strokeDasharray={`${STOP} 1`} className="fc-arm__path" strokeWidth={width(t.n)} /> : null}
                {motion && !idle ? (
                  <circle r={4.5} className="fc-arm__pulse">
                    <animateMotion dur="2.6s" begin={`${0.9 + i * 0.4}s`} repeatCount="indefinite" path={d} keyPoints={stopped ? `0;${STOP};${STOP}` : '0;1;1'} keyTimes="0;0.8;1" calcMode="linear" />
                  </circle>
                ) : null}
                {stopped ? (
                  <g className="fc-arm__stop" transform={`translate(${stop.x},${stop.y})`}>
                    <circle r={10} />
                    <path d="M-4,-4 L4,4 M4,-4 L-4,4" />
                  </g>
                ) : null}
                <circle cx={p.x} cy={p.y} r={NODE} className="fc-node" />
                {t.state === 'flagged' ? (
                  <text x={p.x} y={p.y + 5} textAnchor="middle" className="fc-node__mark">
                    !
                  </text>
                ) : null}
                <text x={p.x + 22} y={idle ? p.y + 5 : p.y - 2} className="fc-node__name">
                  {cut(t.label, t.caption ? 18 : 27)}
                  {t.caption ? <tspan className="fc-node__cap"> {cut(t.caption, 10)}</tspan> : null}
                </text>
                {idle ? null : (
                  <text x={p.x + 22} y={p.y + 15} className="fc-node__note">
                    {note(t)}
                  </text>
                )}
              </g>
            );
          })}
          <g className="fc-hub">
            <circle cx={hub.x} cy={hub.y} r={HUB.r + 12} className="fc-hub__ring" />
            <circle cx={hub.x} cy={hub.y} r={HUB.r} className="fc-hub__disc" />
            <text x={hub.x} y={hub.y - 1} textAnchor="middle" className="fc-hub__name">
              Foresight-L
            </text>
            <text x={hub.x} y={hub.y + 17} textAnchor="middle" className="fc-hub__n">
              {idle ? 'waiting' : fmt(map.total)}
            </text>
          </g>
        </svg>
      </div>
      {idle ? <p className="dim fc-empty">No decisions in this time range. When an agent makes a call, its path shows up here.</p> : null}
    </div>
  );
}
