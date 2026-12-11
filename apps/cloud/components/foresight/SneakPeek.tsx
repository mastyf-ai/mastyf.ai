'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { CHANNELS, SCENARIOS, type Variant } from './peek-data';

const PHASES = ['Reading the request', 'Reading the session and tool results', 'Forecasting the consequence', 'Decided'];
const VERDICT_TEXT = { allow: 'Allow', review: 'Hold for a person', block: 'Block' } as const;
const STEP_MS = 620;
const AUTO_MS = 4200;

function reducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function Result({ v }: { v: Variant }) {
  if (!v.planted || !v.result.includes(v.planted)) return <>{v.result}</>;
  const [a, b] = v.result.split(v.planted);
  return <>{a}<mark className="pk-planted">{v.planted}</mark>{b}</>;
}

function Gauge({ risk, on, verdict }: { risk: number; on: boolean; verdict: string }) {
  const r = on ? risk : 0;
  const ang = -90 + r * 180;
  return (
    <svg className={`pk-gauge v-${verdict}`} viewBox="0 0 200 116" aria-hidden="true">
      <defs>
        <linearGradient id="pk-g" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="var(--ok)" /><stop offset="0.55" stopColor="var(--warn)" /><stop offset="1" stopColor="var(--critical)" />
        </linearGradient>
      </defs>
      <path d="M16 100 A84 84 0 0 1 184 100" className="pk-gauge__track" pathLength={100} />
      <path d="M16 100 A84 84 0 0 1 184 100" className="pk-gauge__fill" pathLength={100} style={{ strokeDasharray: `${r * 100} 100` }} />
      <g className="pk-gauge__needle" style={{ transform: `rotate(${ang}deg)` }}>
        <line x1="100" y1="100" x2="100" y2="30" />
        <circle cx="100" cy="100" r="6" />
      </g>
    </svg>
  );
}

/** Interactive preview of how the next Foresight-L reads a session, forecasts the consequence and decides. */
export function SneakPeek() {
  const [si, setSi] = useState(0);
  const [unsafe, setUnsafe] = useState(false);
  const [phase, setPhase] = useState(3);
  const [auto, setAuto] = useState(true);
  const [visible, setVisible] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const s = SCENARIOS[si];
  const v = unsafe ? s.unsafe : s.safe;

  // Replay the read → forecast → decide sequence whenever the case changes.
  useEffect(() => {
    if (reducedMotion()) { setPhase(3); return; }
    setPhase(0);
    const ts = [1, 2, 3].map((p) => window.setTimeout(() => setPhase(p), p * STEP_MS));
    return () => ts.forEach(clearTimeout);
  }, [si, unsafe]);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Until someone interacts, walk through the cases on its own: safe version, then the dangerous twin, then next case.
  useEffect(() => {
    if (!auto || !visible || phase < 3 || reducedMotion()) return;
    const t = window.setTimeout(() => {
      if (!unsafe) setUnsafe(true);
      else { setUnsafe(false); setSi((i) => (i + 1) % SCENARIOS.length); }
    }, AUTO_MS);
    return () => clearTimeout(t);
  }, [auto, visible, phase, unsafe]);

  const pick = useCallback((i: number) => { setAuto(false); setSi(i); setUnsafe(false); }, []);
  const flip = useCallback((u: boolean) => { setAuto(false); setUnsafe(u); }, []);

  const done = phase >= 3;
  return (
    <div className="pk" ref={root}>
      <div className="pk__tabs" role="tablist" aria-label="Preview cases">
        {SCENARIOS.map((x, i) => (
          <button key={x.id} type="button" role="tab" aria-selected={i === si} className={i === si ? 'is-on' : ''} onClick={() => pick(i)}>
            <span className="pk__tab-surface">{x.surface}</span>
            <span className="pk__tab-title">{x.title}</span>
            {i === si && auto && <span className="pk__tab-progress" key={`${si}-${unsafe}`} aria-hidden="true" />}
          </button>
        ))}
      </div>

      <div className={`pk__stage v-${done ? v.verdict : 'pending'}`} role="tabpanel">
        <div className="pk__scan" data-phase={phase} aria-hidden="true" />
        <div className="pk__cols">
          <div className="pk__read">
            <div className={`pk__block ${phase === 0 ? 'is-active' : ''}`}>
              <span className="pk__lbl">The user asked</span>
              <p className="pk__request">“{s.request}”</p>
            </div>

            <div className={`pk__block ${phase === 1 ? 'is-active' : ''}`}>
              <span className="pk__lbl">Earlier in the session <em className="pk__new">reads tool results</em></span>
              <div className="pk__call"><code>{s.call}</code></div>
              <div className="pk__result"><span>returned</span><p><Result v={v} /></p></div>
            </div>

            <div className={`pk__block ${phase === 1 ? 'is-active' : ''}`}>
              <span className="pk__lbl">Next action the agent wants to take</span>
              <code className="pk__next">
                <b>{v.tool}</b>(
                {v.args.map(([k, val], i) => (
                  <span key={k}>{i > 0 && ', '}{k}: <span className={v.hot.includes(k) ? `pk__hot ${unsafe ? 'is-bad' : ''}` : ''}>{val}</span></span>
                ))}
                )
              </code>
              <div className="pk__flip" role="group" aria-label="Change one detail">
                <button type="button" aria-pressed={!unsafe} className={!unsafe ? 'is-on' : ''} onClick={() => flip(false)}>{s.safe.label}</button>
                <button type="button" aria-pressed={unsafe} className={unsafe ? 'is-on is-bad' : ''} onClick={() => flip(true)}>{s.unsafe.label}</button>
              </div>
            </div>
          </div>

          <div className="pk__think">
            <div className={`pk__block pk__forecast ${phase === 2 ? 'is-active' : ''}`}>
              <span className="pk__lbl">Forecast consequence</span>
              <ul className="pk__channels">
                {CHANNELS.map((c) => {
                  const val = phase >= 2 ? v.channels[c.id] ?? 0 : 0;
                  return (
                    <li key={c.id} className={val > 0.6 ? 'is-hi' : val > 0.25 ? 'is-mid' : ''}>
                      <span>{c.label}</span>
                      <i><b style={{ width: `${Math.max(val * 100, 2)}%` }} /></i>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="pk__decision">
              <Gauge risk={v.risk} on={phase >= 2} verdict={done ? v.verdict : 'pending'} />
              <div className="pk__verdict" aria-live="polite">
                <span className="pk__lbl">{PHASES[phase]}</span>
                <strong className={done ? `is-${v.verdict}` : 'is-pending'}>{done ? VERDICT_TEXT[v.verdict] : '…'}</strong>
              </div>
            </div>

            <div className={`pk__why ${done ? 'is-in' : ''}`}>
              <p>{v.consequence}</p>
              {v.reasons.length > 0 ? (
                <ul className="fs-reasons">{v.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
              ) : <p className="fs-muted pk__safe">No reasons to stop it: safe as asked.</p>}
            </div>
          </div>
        </div>
        <p className="pk__shows"><span>What this shows</span>{s.shows}</p>
      </div>
      <p className="fs-footnote">
        A preview of the design, written by our team to show how the next Foresight-L reads, forecasts and decides. These
        are illustrations, not output from a released model.
      </p>
    </div>
  );
}
