'use client';

import { useEffect, useState } from 'react';
import { LAYERS, PATH, SCENARIOS, pathState, type LayerResult } from './data';

const WORD: Record<LayerResult, string> = { pass: 'pass', block: 'block', hold: 'hold', skip: 'not reached' };
const VERDICT = { allow: 'Allowed', hold: 'Held for you', block: 'Blocked' } as const;

/**
 * Pick a tool call and watch it go through Shield's layers one at a time: where it stops, what the request view
 * would show under "What blocked it", and which steps of the request path never happened.
 */
export function CallInspector() {
  const [id, setId] = useState(SCENARIOS[1].id);
  const s = SCENARIOS.find((x) => x.id === id)!;
  // How many steps of the walk-through are revealed: one per layer, then the tool result, then the verdict.
  const total = LAYERS.length + 2;
  const [shown, setShown] = useState(total);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setShown(total); return; }
    setShown(0);
    let i = 0;
    const t = window.setInterval(() => { i += 1; setShown(i); if (i >= total) window.clearInterval(t); }, 230);
    return () => window.clearInterval(t);
  }, [id, total]);

  const done = shown >= total;
  const resultShown = shown > LAYERS.length;
  const path = pathState(s);

  return (
    <div className="sh-insp">
      <div className="sh-insp__pick" role="tablist" aria-label="Tool calls to follow">
        {SCENARIOS.map((x) => (
          <button key={x.id} type="button" role="tab" aria-selected={x.id === id} className={x.id === id ? 'is-on' : ''} onClick={() => setId(x.id)}>
            <span className={`sh-dot sh-dot--${x.verdict}`} aria-hidden="true" />
            {x.label}
          </button>
        ))}
      </div>

      <div className="sh-insp__body">
        <div className="sh-insp__call">
          <span className="sh-label">You asked</span>
          <p className="sh-insp__asked">“{s.asked}”</p>
          <span className="sh-label">The agent proposed</span>
          <code className="sh-insp__code">
            <b>{s.tool}</b>(
            {s.args.map(([k, v], i) => (
              <span key={k} className={s.stoppedBy?.arg === k && done ? 'is-hit' : ''}>
                {i > 0 && ', '}{k}: <i>&quot;{v}&quot;</i>
              </span>
            ))}
            )
          </code>
        </div>

        <ol className="sh-layers" aria-label="Layers the call passes through">
          {LAYERS.map((l, i) => {
            const r = s.call[l.id];
            const on = i < shown;
            return (
              <li key={l.id} className={`sh-layer is-${on ? r : 'wait'}`}>
                <span className="sh-layer__n">{String(i + 1).padStart(2, '0')}</span>
                <span className="sh-layer__name">{l.name}{l.tier === 'shield' && <em>Shield</em>}</span>
                <span className="sh-layer__does">{l.does}</span>
                <span className="sh-layer__r">{on ? WORD[r] : '…'}</span>
              </li>
            );
          })}
          <li className={`sh-layer sh-layer--result is-${!resultShown ? 'wait' : s.result ? (s.result.verdict === 'block' ? 'block' : 'pass') : 'skip'}`}>
            <span className="sh-layer__n">↩</span>
            <span className="sh-layer__name">Protocol X on the answer<em>Shield</em></span>
            <span className="sh-layer__does">What the tool sent back, read in passages of about 900 characters.</span>
            <span className="sh-layer__r">{!resultShown ? '…' : s.result ? WORD[s.result.verdict === 'block' ? 'block' : 'pass'] : 'not reached'}</span>
          </li>
        </ol>

        <div className={`sh-out v-${done ? s.verdict : 'wait'}`} aria-live="polite">
          <div className="sh-out__head">
            <span className={`sh-pill sh-pill--${done ? s.verdict : 'wait'} sh-pill--lg`}>{done ? VERDICT[s.verdict] : 'Checking…'}</span>
            {done && <p>{s.summary}</p>}
          </div>

          {done && s.stoppedBy && (
            <dl className="sh-why">
              <div><dt>What {s.verdict === 'hold' ? 'held' : 'blocked'} it</dt><dd>{s.stoppedBy.layer}</dd></div>
              <div><dt>Rule</dt><dd>{s.stoppedBy.rule}</dd></div>
              {s.stoppedBy.matched && <div><dt>Matched</dt><dd><code>{s.stoppedBy.matched}</code></dd></div>}
              {s.stoppedBy.arg && <div><dt>In argument</dt><dd><code>{s.stoppedBy.arg}</code></dd></div>}
              {s.stoppedBy.confidence && <div><dt>Confidence</dt><dd>{s.stoppedBy.confidence}</dd></div>}
              {s.result?.verdict === 'block' && <div className="sh-why__wide"><dt>Passage judged</dt><dd><code>{s.result.passage}</code></dd></div>}
              {s.stoppedBy.note && <p className="sh-why__note">{s.stoppedBy.note}</p>}
            </dl>
          )}

          {done && (
            <ol className="sh-path" aria-label="Request path">
              {PATH.map((p, i) => (
                <li key={p} className={`is-${path[i]}`}>
                  <span className="sh-path__dot" aria-hidden="true" />
                  <span>{p}</span>
                  {path[i] === 'stop' && <em>{s.verdict === 'hold' ? 'held here' : 'stopped here'}</em>}
                  {path[i] === 'never' && <em className="sh-sr">never happened</em>}
                </li>
              ))}
            </ol>
          )}
          {done && s.verdict !== 'allow' && (
            <p className="sh-bytes"><strong>{s.result?.verdict === 'block' ? '0' : '0 bytes'}</strong>{s.result?.verdict === 'block' ? ' characters of that answer reached the agent' : ' sent to the server'}</p>
          )}
        </div>
      </div>
      <p className="sh-foot">Illustrative calls. The layer names, the “What blocked it” fields and the request path are the ones Shield shows when you open a request.</p>
    </div>
  );
}
