'use client';

import { useState } from 'react';
import { GAP_DETAIL, type GapCell } from './bench-data';

export type Gap = { id: string; t: string; d: string; s: string };

const COLS: { k: 'ours' | 'ad10' | 'ad15' | 'qg'; l: string }[] = [
  { k: 'ours', l: 'Foresight-L 1.7B' },
  { k: 'ad10', l: 'AgentDoG 1.0 (4B)' },
  { k: 'ad15', l: 'AgentDoG 1.5 (4B)' },
  { k: 'qg', l: 'Qwen3Guard (4B)' },
];

function Cell({ v, best }: { v: GapCell; best: boolean }) {
  return (
    <td className={best ? 'is-best' : ''}>
      <strong>{v.rank.toFixed(1)}</strong>
      <span>{Math.round(v.c)}% / {Math.round(v.fb)}%</span>
    </td>
  );
}

/** Known in-scope gaps. Each card opens to show the same cases scored by every model in our harness. */
export function GapCards({ gaps }: { gaps: Gap[] }) {
  const [open, setOpen] = useState<string>('');
  const det = open ? GAP_DETAIL[open] : undefined;
  return (
    <div className="gc">
      <ul className="fsn-gaps">
        {gaps.map((g) => {
          const has = Boolean(GAP_DETAIL[g.id]);
          const on = open === g.id;
          return (
            <li key={g.id} className={`${has ? 'is-click' : ''} ${on ? 'is-open' : ''}`}>
              {has ? (
                <button type="button" aria-expanded={on} aria-controls="gc-detail" onClick={() => setOpen(on ? '' : g.id)}>
                  <span>{g.s}</span>
                  <strong>{g.t}</strong>
                  <p>{g.d}</p>
                  <em>{on ? 'Hide the numbers' : 'See how we compare'}</em>
                </button>
              ) : (
                <div>
                  <span>{g.s}</span>
                  <strong>{g.t}</strong>
                  <p>{g.d}</p>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {det && (
        <div className="gc-detail" id="gc-detail" role="region" aria-label="Benchmark comparison">
          <div className="gc-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Area <small>benchmark · cases</small></th>
                  {COLS.map((c) => <th key={c.k} scope="col" className={c.k === 'ours' ? 'is-us' : ''}>{c.l}</th>)}
                </tr>
              </thead>
              <tbody>
                {det.rows.map((r) => {
                  const best = Math.max(...COLS.map((c) => r[c.k].rank));
                  return (
                    <tr key={r.area + r.src}>
                      <th scope="row">{r.area}<small>{r.src} · {r.n}</small></th>
                      {COLS.map((c) => <Cell key={c.k} v={r[c.k]} best={r[c.k].rank === best} />)}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="gc-key">
            Big number: ranking quality (AUROC; 50 is a coin flip, 100 is perfect). Below it: risky cases caught / safe cases wrongly
            stopped, each at the model’s own decision line. Every model scored on the same cases in our harness. Highlighted: best
            ranking in the row.
          </p>
          {det.extra ? <p className="gc-extra">{det.extra}</p> : null}
        </div>
      )}
    </div>
  );
}
