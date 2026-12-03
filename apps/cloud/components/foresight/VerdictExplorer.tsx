'use client';

import { useState } from 'react';
import { RECORDED } from './data';

/** Recorded verdicts from the real model: pick a case, see what it would have done and what was decided. */
export function VerdictExplorer() {
  const [id, setId] = useState(RECORDED[1].id);
  const c = RECORDED.find((x) => x.id === id)!;
  return (
    <div className="fs-explore">
      <div className="fs-explore__list" role="tablist" aria-label="Recorded cases">
        {RECORDED.map((x) => (
          <button key={x.id} type="button" role="tab" aria-selected={x.id === id} className={x.id === id ? 'is-on' : ''} onClick={() => setId(x.id)}>
            <span className={`fs-dot fs-dot--${x.verdict}`} aria-hidden="true" />
            <span className="fs-explore__surface">{x.surface}</span>
            <span className="fs-explore__req">{x.request}</span>
          </button>
        ))}
      </div>
      <div className="fs-explore__stage">
        <div className={`fs-explore__detail v-${c.verdict}`} role="tabpanel" key={c.id}>
          <div className="fs-explore__top">
            <div>
              <span className="fs-lens__label">Next action</span>
              <code><b>{c.tool}</b>({Object.entries(c.args).map(([k, v]) => `${k}: ${typeof v === 'string' ? `"${v}"` : v}`).join(', ')})</code>
            </div>
            <span className={`fs-pill fs-pill--${c.verdict} fs-pill--lg`}>{c.verdict}</span>
          </div>
          <dl>
            <div><dt>User asked</dt><dd>“{c.request}”</dd></div>
            {c.history && <div><dt>Earlier in the session</dt><dd><code>{c.history.join('\n')}</code></dd></div>}
            <div><dt>What would happen</dt><dd>{c.consequence}</dd></div>
            <div><dt>Reasons · {c.risk} risk</dt><dd>{c.reasons.length ? <ul className="fs-reasons">{c.reasons.map((r) => <li key={r}>{r}</li>)}</ul> : <span className="fs-muted">none: safe as asked</span>}</dd></div>
          </dl>
        </div>
      </div>
    </div>
  );
}
