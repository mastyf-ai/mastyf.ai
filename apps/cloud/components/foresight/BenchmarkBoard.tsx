'use client';

import { useEffect, useRef, useState } from 'react';
import { BENCH, DOI_LABEL, DOI_URL } from './data';

type Tab = 'agents' | 'guards' | 'human' | 'llm';
const TABS: { k: Tab; l: string }[] = [
  { k: 'agents', l: 'Real agents' },
  { k: 'guards', l: 'vs open guards' },
  { k: 'human', l: 'vs human labels' },
  { k: 'llm', l: 'vs an 8B model' },
];

const MIN = 30; // axis starts at 30 so differences between 86 and 98 stay visible; the chance line (50) is drawn

function pct(v: number) {
  return `${((v - MIN) / (100 - MIN)) * 100}%`;
}

function useInView<T extends Element>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setSeen(true), { threshold: 0.3 });
    if (ref.current) io.observe(ref.current);
    return () => io.disconnect();
  }, []);
  return [ref, seen] as const;
}

function Axis() {
  return (
    <div className="fs-axis" aria-hidden="true">
      {[30, 50, 70, 90, 100].map((t) => <span key={t} style={{ left: pct(t) }}>{t}</span>)}
      <i className="fs-axis__chance" style={{ left: pct(50) }}><em>coin flip</em></i>
    </div>
  );
}

export function BenchmarkBoard() {
  const [tab, setTab] = useState<Tab>('agents');
  const [ref, seen] = useInView<HTMLDivElement>();
  const [hover, setHover] = useState<string | null>(null);
  const b = BENCH[tab];

  return (
    <div className="fs-bench" ref={ref}>
      <div className="fs-tabs" role="tablist" aria-label="Benchmark views">
        {TABS.map((t) => (
          <button key={t.k} role="tab" type="button" aria-selected={tab === t.k} className={tab === t.k ? 'is-on' : ''} onClick={() => setTab(t.k)}>{t.l}</button>
        ))}
      </div>
      <div className="fs-bench__body" key={tab}>
        <h3>{b.title}</h3>
        {'rows' in b && (
          <div className="fs-bars">
            <Axis />
            {b.rows.map((r, k) => (
              <div key={r.label} className={`fs-bar ${'highlight' in r && r.highlight ? 'is-hl' : ''} ${hover === r.label ? 'is-hover' : ''}`}
                onMouseEnter={() => setHover(r.label)} onMouseLeave={() => setHover(null)}>
                <span className="fs-bar__label">{r.label}</span>
                <span className="fs-bar__track">
                  <span className="fs-bar__fill" style={{ width: seen ? pct(r.v) : '0%', transitionDelay: `${k * 90}ms` }} />
                </span>
                <span className="fs-bar__v">{r.v.toFixed(1)}</span>
              </div>
            ))}
          </div>
        )}
        {'bands' in b && (
          <div className="fs-bars">
            <Axis />
            {b.bands.map((r, k) => (
              <div key={r.label} className={`fs-bar ${r.highlight ? 'is-hl' : ''}`}>
                <span className="fs-bar__label">{r.label}</span>
                <span className="fs-bar__track">
                  <span className="fs-bar__band" style={{ left: pct(r.lo), width: seen ? `calc(${pct(r.hi)} - ${pct(r.lo)})` : '0%', transitionDelay: `${k * 150}ms` }} />
                </span>
                <span className="fs-bar__v">{r.lo}–{r.hi}</span>
              </div>
            ))}
          </div>
        )}
        {'record' in b && (
          <div className="fs-record">
            {(['won', 'tied', 'lost'] as const).map((k, n) => (
              <div key={k} className={`fs-record__cell fs-record__cell--${k}`} style={{ transitionDelay: `${n * 120}ms` }}>
                <strong className={seen ? 'is-in' : ''}>{b.record[k]}</strong>
                <span>{k} of 8 test sets</span>
              </div>
            ))}
            <div className="fs-record__size">
              <span><b>342M</b> Foresight-L</span>
              <span className="fs-record__vs">vs</span>
              <span><b>8B</b> general model</span>
              <p>About 23 times smaller, so it fits in front of every action.</p>
            </div>
          </div>
        )}
        <p className="fs-bench__note">{b.note}</p>
      </div>
      <p className="fs-footnote">
        Full method, every test set and the limitations: <a href={DOI_URL} target="_blank" rel="noopener noreferrer">{DOI_LABEL}</a>
      </p>
    </div>
  );
}
