'use client';

import { useMemo, useState } from 'react';
import { CATS, SCOPES, type Scope } from './bench-data';

type Filter = Scope | 'all';
type Sort = 'gap' | 'ours';

function status(ours: number, them: number) {
  const d = ours - them;
  if (d >= 1) return { k: 'lead', t: 'We lead' };
  if (d > -3) return { k: 'level', t: 'Level' };
  return { k: 'behind', t: 'We trail' };
}

export function CategoryExplorer() {
  const [f, setF] = useState<Filter>('core');
  const [sort, setSort] = useState<Sort>('gap');
  const rows = useMemo(() => {
    const r = CATS.filter((c) => f === 'all' || c.scope === f);
    return [...r].sort((a, b) => (sort === 'gap' ? b.ours - b.them - (a.ours - a.them) : b.ours - a.ours));
  }, [f, sort]);
  const count = (k: string) => rows.filter((c) => status(c.ours, c.them).k === k).length;
  const scope = SCOPES.find((s) => s.key === f);

  return (
    <div className="ce">
      <div className="ce-bar">
        <div className="bc-tabs" role="tablist" aria-label="Filter by scope">
          {SCOPES.map((s) => (
            <button key={s.key} role="tab" aria-selected={f === s.key} className={f === s.key ? 'is-on' : ''} onClick={() => setF(s.key)}>{s.label}</button>
          ))}
          <button role="tab" aria-selected={f === 'all'} className={f === 'all' ? 'is-on' : ''} onClick={() => setF('all')}>Everything</button>
        </div>
        <label className="ce-sort">
          Sort by
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            <option value="gap">Where we lead most</option>
            <option value="ours">Our score</option>
          </select>
        </label>
      </div>
      <p className="bc-explain">{scope ? scope.d : 'Every area we could break out of the two benchmarks, in one list.'}</p>

      <div className="ce-tally" aria-live="polite">
        <span className="bc-badge bc-badge--lead">{count('lead')} lead</span>
        <span className="bc-badge bc-badge--level">{count('level')} level</span>
        <span className="bc-badge bc-badge--behind">{count('behind')} trail</span>
        <span className="ce-key"><i className="ce-key__us" /> Foresight-L <i className="ce-key__them" /> AgentDoG 1.0 (4B)</span>
      </div>

      <ol className="ce-list">
        {rows.map((c) => {
          const s = status(c.ours, c.them);
          const lo = 40;
          const pos = (v: number) => `${((Math.max(v, lo) - lo) / (100 - lo)) * 100}%`;
          return (
            <li key={c.name + c.src} className={`ce-row is-${s.k}`}>
              <div className="ce-name">
                <strong>{c.name}</strong>
                <span>{c.src}{f === 'all' && ` · ${SCOPES.find((x) => x.key === c.scope)!.short}`}</span>
              </div>
              <div className="ce-dumb" title={`Foresight-L ${c.ours} · AgentDoG ${c.them}`}>
                <i className="ce-dumb__line" style={{ left: pos(Math.min(c.ours, c.them)), right: `calc(100% - ${pos(Math.max(c.ours, c.them))})` }} />
                <i className="ce-dumb__them" style={{ left: pos(c.them) }} />
                <i className="ce-dumb__us" style={{ left: pos(c.ours) }} />
              </div>
              <div className="ce-nums"><b>{c.ours.toFixed(1)}</b><span>vs {c.them.toFixed(1)}</span></div>
              <span className={`bc-badge bc-badge--${s.k}`}>{s.t}</span>
              {(c.oc || c.note) && (
                <p className="ce-note">
                  {c.oc && <>Caught / false blocks: <b>us {c.oc}</b> · them {c.tc}. </>}
                  {c.note}
                </p>
              )}
            </li>
          );
        })}
      </ol>
      <p className="fs-footnote">Ranking quality (AUROC), scale from 40 to 100. Areas with fewer than 25 cases are left out. “Caught / false blocks” is in percent, at each model’s own decision line.</p>
    </div>
  );
}
