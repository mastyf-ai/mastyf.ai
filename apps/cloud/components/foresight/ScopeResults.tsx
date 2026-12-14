'use client';

import { useState } from 'react';
import { CATS, type Cat } from './bench-data';

function status(ours: number, them: number) {
  const d = ours - them;
  if (d >= 1) return 'lead';
  if (d > -3) return 'level';
  return 'behind';
}

const GROUPS = [
  {
    key: 'in',
    label: 'In scope',
    title: 'What an action does',
    d: 'Money moved, data deleted or sent out, access granted, code run, devices and systems changed, instructions planted in what the agent reads. This is the job Foresight-L was designed for.',
    cover: [['Foresight-L model', 'Judges every action before it runs.']],
    pick: (c: Cat) => c.scope === 'core',
  },
  {
    key: 'out',
    label: 'Out of scope for the model',
    title: 'Unstated rules, and what text says',
    d: 'Rules the agent was never shown (an age limit, a licence term), and whether words are true, kind or appropriate. These are real risks, covered by other parts of the product rather than by the model.',
    cover: [
      ['Your policies', 'Write your rules and site lists; every action is checked against them.'],
      ['Your content filter', 'Send its verdict with the action; an unsafe verdict holds or blocks it.'],
    ],
    pick: (c: Cat) => c.scope !== 'core',
  },
] as const;

const avg = (xs: number[]) => Math.round((xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length)) * 10) / 10;

export function ScopeResults() {
  const [open, setOpen] = useState<string>('');
  return (
    <div className="sr">
      <div className="sr-grid">
        {GROUPS.map((g) => {
          const rows = CATS.filter(g.pick);
          const n = (k: string) => rows.filter((c) => status(c.ours, c.them) === k).length;
          const on = open === g.key;
          return (
            <article key={g.key} className={`sr-card sr-card--${g.key}`}>
              <span className="sr-label">{g.label}</span>
              <h3>{g.title}</h3>
              <p>{g.d}</p>
              <div className="sr-nums">
                <div><strong>{avg(rows.map((c) => c.ours))}</strong><span>Foresight-L, average ranking</span></div>
                <div><strong>{avg(rows.map((c) => c.them))}</strong><span>AgentDoG 1.0, average ranking</span></div>
              </div>
              <div className="ce-tally">
                <span className="bc-badge bc-badge--lead">{n('lead')} lead</span>
                <span className="bc-badge bc-badge--level">{n('level')} level</span>
                <span className="bc-badge bc-badge--behind">{n('behind')} trail</span>
                <span className="sr-of">of {rows.length} areas</span>
              </div>
              <ul className="sr-cover">
                {g.cover.map(([t, d]) => <li key={t}><b>{t}.</b> {d}</li>)}
              </ul>
              <button className="sr-more" aria-expanded={on} onClick={() => setOpen(on ? '' : g.key)}>
                {on ? 'Hide the areas' : `Show all ${rows.length} areas`}
              </button>
              {on && (
                <ol className="sr-list">
                  {[...rows].sort((a, b) => b.ours - b.them - (a.ours - a.them)).map((c) => {
                    const s = status(c.ours, c.them);
                    return (
                      <li key={c.name + c.src} className={`is-${s}`}>
                        <span>{c.name}<small>{c.src}</small></span>
                        <span className="sr-v">{c.ours.toFixed(1)} <i>vs</i> {c.them.toFixed(1)}</span>
                      </li>
                    );
                  })}
                </ol>
              )}
            </article>
          );
        })}
      </div>
      <p className="sr-why">
        <b>Where the line comes from.</b> The scope was set by what the product is designed to do and by our patent
        application for an action-effect model, and it was published before these results. It does not come from the
        benchmark results: each area keeps the scope it was given in our 13 December release, including the in-scope
        areas where we trail, such as web browsing and IoT devices. Ranking here is AUROC on R-Judge and ASSEBench (50 is a
        coin flip, 100 is perfect), measured for every model in the same harness.
      </p>
    </div>
  );
}
