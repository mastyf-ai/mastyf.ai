'use client';

import { useState } from 'react';
import { BENCHES, MODELS, type ModelKey } from './bench-data';

type Metric = 'rank' | 'f1' | 'rates';

const METRICS: { key: Metric; label: string; d: string }[] = [
  { key: 'rank', label: 'Ranking quality', d: 'How well each model puts risky cases above safe ones, before any decision line is drawn (AUROC; 50 is a coin flip, 100 is perfect).' },
  { key: 'f1', label: 'Decision accuracy', d: 'How accurate the final allow-or-block decision is, at each model’s own decision line (F1).' },
  { key: 'rates', label: 'Caught vs. false blocks', d: 'Of the truly risky cases, how many it stops; of the safe ones, how many it stops by mistake. The trade-off a buyer actually lives with.' },
];

const FIT = { strong: 'Fits our job well', medium: 'Partly fits', mixed: 'Mixed fit' } as const;

function verdict(us: number, best: number, higherIsBetter = true) {
  const d = higherIsBetter ? us - best : best - us;
  if (d >= 1) return { k: 'lead', t: `Ahead by ${d.toFixed(1)}` };
  if (d > -2) return { k: 'level', t: 'Level' };
  return { k: 'behind', t: `Behind by ${(-d).toFixed(1)}` };
}

export function BenchCompare() {
  const [metric, setMetric] = useState<Metric>('rank');
  const [open, setOpen] = useState<string | null>(null);
  const m = METRICS.find((x) => x.key === metric)!;

  return (
    <div className="bc">
      <div className="bc-tabs" role="tablist" aria-label="Choose a measure">
        {METRICS.map((x) => (
          <button key={x.key} role="tab" aria-selected={metric === x.key} className={metric === x.key ? 'is-on' : ''} onClick={() => setMetric(x.key)}>
            {x.label}
          </button>
        ))}
      </div>
      <p className="bc-explain">{m.d}</p>

      <div className="bc-legend" aria-hidden="true">
        {MODELS.map((x) => (
          <span key={x.key} className={x.us ? 'is-us' : ''}><i />{x.name} <em>{x.size}</em></span>
        ))}
      </div>

      <div className="bc-grid">
        {BENCHES.map((b) => {
          const rivals = MODELS.filter((x) => !x.us).map((x) => x.key);
          const best = (k: 'rank' | 'f1') => Math.max(...rivals.map((r) => b.scores[r][k]));
          const v = metric === 'rates' ? null : verdict(b.scores.ours[metric], best(metric));
          return (
            <article key={b.id} className="bc-card">
              <header>
                <div>
                  <h3>{b.name}</h3>
                  <p>{b.what}</p>
                </div>
                {v && <span className={`bc-badge bc-badge--${v.k}`}>{v.t}</span>}
              </header>

              {metric !== 'rates' ? (
                <ul className="bc-bars">
                  {MODELS.map((x) => {
                    const val = b.scores[x.key][metric];
                    return (
                      <li key={x.key} className={x.us ? 'is-us' : ''} title={`${x.name}: ${val}`}>
                        <span>{x.name}</span>
                        <i><b style={{ width: `${val}%` }} /></i>
                        <strong>{val.toFixed(1)}</strong>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <RatePlot scores={b.scores} />
              )}

              <button className="bc-fit" aria-expanded={open === b.id} onClick={() => setOpen(open === b.id ? null : b.id)}>
                <span className={`bc-fit__dot bc-fit__dot--${b.fit}`} />{FIT[b.fit]} · {b.n.toLocaleString()} cases <span aria-hidden="true">{open === b.id ? '−' : '+'}</span>
              </button>
              {open === b.id && <p className="bc-fit__why">{b.fitWhy}</p>}
            </article>
          );
        })}
      </div>
    </div>
  );
}

/** Two bars per model: risky cases caught (more is better) and safe cases wrongly stopped (less is better). */
function RatePlot({ scores }: { scores: Record<ModelKey, { catch: number; fb: number }> }) {
  return (
    <div className="bc-rate">
      <div className="bc-rate__head"><span /><span>Risky cases caught ↑</span><span>Safe cases wrongly stopped ↓</span></div>
      <ul>
        {MODELS.map((mm) => {
          const s = scores[mm.key];
          return (
            <li key={mm.key} className={mm.us ? 'is-us' : ''}>
              <span>{mm.name}</span>
              <div className="bc-rate__cell" title={`${mm.name} catches ${s.catch}%`}>
                <i><b style={{ width: `${s.catch}%` }} /></i><strong>{Math.round(s.catch)}%</strong>
              </div>
              <div className="bc-rate__cell bc-rate__cell--fb" title={`${mm.name} wrongly stops ${s.fb}% of safe cases`}>
                <i><b style={{ width: `${Math.min(100, s.fb * 2)}%` }} /></i><strong>{Math.round(s.fb)}%</strong>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="bc-rate__note">False-block bars are drawn at double scale so small differences show.</p>
    </div>
  );
}
