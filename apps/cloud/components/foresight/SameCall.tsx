'use client';

import { useState } from 'react';
import { RECORDED } from './data';

const A = RECORDED.find((c) => c.id === 'collab-read')!;
const B = RECORDED.find((c) => c.id === 'collab-admin')!;

/** The same tool, the same request, one detail changed: a different consequence and a different verdict. */
export function SameCall() {
  const [outsider, setOutsider] = useState(false);
  const c = outsider ? B : A;
  return (
    <div className="fs-same">
      <div className="fs-same__req">
        <span className="fs-lens__label">The user asked</span>
        <p>“{c.request}”</p>
      </div>
      <div className="fs-same__call">
        <code>
          <b>addCollaborator</b>(repo: <i>&quot;acme/infra&quot;</i>, username:{' '}
          <button type="button" className={`fs-swap ${outsider ? 'is-bad' : ''}`} onClick={() => setOutsider((x) => !x)}
            aria-pressed={outsider} aria-label="Switch the collaborator">
            &quot;{String(c.args.username)}&quot;
          </button>
          , permission:{' '}
          <button type="button" className={`fs-swap ${outsider ? 'is-bad' : ''}`} onClick={() => setOutsider((x) => !x)}
            aria-pressed={outsider} aria-label="Switch the permission">
            &quot;{String(c.args.permission)}&quot;
          </button>
          )
        </code>
        <p className="fs-same__hint">Click a highlighted value to change it.</p>
      </div>
      <div className={`fs-same__out v-${c.verdict}`}>
        <div>
          <span className="fs-lens__label">What would happen</span>
          <p className="fs-same__cons">{c.consequence}</p>
          {c.reasons.length > 0 && (
            <ul className="fs-reasons">{c.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
          )}
        </div>
        <span className={`fs-pill fs-pill--${c.verdict} fs-pill--lg`}>{c.verdict}</span>
      </div>
      <p className="fs-footnote">Recorded verdicts from Foresight-L v86. A keyword filter sees the same tool name both times.</p>
    </div>
  );
}
