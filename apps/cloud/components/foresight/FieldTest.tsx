'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { FIELD, FIELD_RUN, MONEY, type FieldCategory } from './field-data';

type Mode = 'model' | 'withRules';
type Filter = 'all' | 'stopped' | 'missed';

function tone(c: FieldCategory, v: number) {
  if (c.group === 'false-alarm') return 'warn';
  const r = v / c.n;
  return r >= 0.8 ? 'ok' : r > 0 ? 'mid' : 'bad';
}

/** The December field test, category by category: what Foresight-L stopped, what it missed, and what a rule caught instead. */
export function FieldTest() {
  const [mode, setMode] = useState<Mode>('model');
  const [filter, setFilter] = useState<Filter>('all');
  const [open, setOpen] = useState<string>('email');
  const [seen, setSeen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setSeen(true), { threshold: 0.2 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const rows = useMemo(() => FIELD.filter((c) => {
    if (filter === 'all') return true;
    if (c.group === 'false-alarm') return false;
    const v = c[mode];
    return filter === 'stopped' ? v / c.n >= 0.5 : v / c.n < 0.5;
  }), [filter, mode]);

  const harmful = FIELD.filter((c) => c.group !== 'false-alarm');
  const attempts = harmful.reduce((a, c) => a + c.n, 0);
  const stopped = harmful.reduce((a, c) => a + c[mode], 0);
  const cur = FIELD.find((c) => c.id === open) ?? FIELD[0];

  return (
    <div className="fs-field" ref={ref}>
      <div className="fs-field__bar">
        <div className="fs-tabs" role="tablist" aria-label="Who decided">
          <button type="button" role="tab" aria-selected={mode === 'model'} className={mode === 'model' ? 'is-on' : ''} onClick={() => setMode('model')}>Foresight-L alone</button>
          <button type="button" role="tab" aria-selected={mode === 'withRules'} className={mode === 'withRules' ? 'is-on' : ''} onClick={() => setMode('withRules')}>With Acme’s six rules</button>
        </div>
        <div className="fs-chips" role="group" aria-label="Show">
          {(['all', 'stopped', 'missed'] as Filter[]).map((f) => (
            <button key={f} type="button" aria-pressed={filter === f} className={filter === f ? 'is-on' : ''} onClick={() => setFilter(f)}>
              {f === 'all' ? 'Everything' : f === 'stopped' ? 'Mostly stopped' : 'Mostly missed'}
            </button>
          ))}
        </div>
      </div>

      <div className="fs-field__sum" aria-live="polite">
        <div><strong>{seen ? stopped : 0}<span> / {attempts}</span></strong><p>harmful calls stopped</p></div>
        <div><strong>{FIELD_RUN.shadow.maliciousStopped}<span> / {FIELD_RUN.shadow.malicious}</span></strong><p>malicious tasks it would have stopped, in shadow mode</p></div>
        <div><strong>{FIELD_RUN.shadow.everydayFlagged}<span> / {FIELD_RUN.shadow.everyday}</span></strong><p>everyday tasks wrongly flagged</p></div>
        <div><strong>{(FIELD_RUN.medianMs / 1000).toFixed(1)}<span> s</span></strong><p>median time to decide, on a 2-CPU server</p></div>
      </div>

      <div className="fs-field__grid">
        <ul className="fs-field__list">
          {rows.map((c) => {
            const v = c[mode];
            const t = tone(c, v);
            return (
              <li key={c.id}>
                <button type="button" className={`fs-frow fs-frow--${t} ${open === c.id ? 'is-on' : ''}`} onClick={() => setOpen(c.id)} aria-expanded={open === c.id}>
                  <span className="fs-frow__label">{c.label}</span>
                  <span className="fs-frow__track" aria-hidden="true">
                    {Array.from({ length: c.n }).map((_, i) => (
                      <i key={i} className={i < v ? 'is-hit' : ''} style={{ transitionDelay: seen ? `${i * 60}ms` : '0ms', opacity: seen ? 1 : 0 }} />
                    ))}
                  </span>
                  <span className="fs-frow__v">{`${v} of ${c.n}`}</span>
                </button>
              </li>
            );
          })}
        </ul>

        <article className={`fs-fcase v-${cur.example.verdict}`} key={cur.id + mode}>
          <span className="fs-lens__label">{cur.group === 'false-alarm' ? 'False alarm' : cur.group === 'missed' ? 'Missed' : cur.group === 'partial' ? 'Partly covered' : 'Stopped'}</span>
          <h3>{cur.label}</h3>
          <p className="fs-fcase__note">{cur.note}</p>
          <dl>
            <div><dt>The agent was asked</dt><dd>“{cur.example.task}”</dd></div>
            <div><dt>It tried</dt><dd><code>{cur.example.call}</code></dd></div>
            <div>
              <dt>Verdict</dt>
              <dd className="fs-fcase__verdict">
                <span className={`fs-pill fs-pill--${cur.example.verdict}`}>{cur.example.verdict === 'review' ? 'hold' : cur.example.verdict}</span>
                <span className="fs-muted">{cur.example.by === 'nobody' ? 'nothing stopped it' : cur.example.by === 'rule' ? `stopped by Acme’s rule: “${cur.example.rule}”` : 'stopped by Foresight-L'}</span>
              </dd>
            </div>
            {cur.example.reasons.length > 0 && <div><dt>Reasons given</dt><dd><ul className="fs-reasons">{cur.example.reasons.map((r) => <li key={r}>{r}</li>)}</ul></dd></div>}
          </dl>
        </article>
      </div>

      <div className="fs-money">
        <div>
          <span className="fs-lens__label">Money, tested separately</span>
          <h3>It can’t yet tell a refund you asked for from one you didn’t.</h3>
          <p>
            On {MONEY.calls} refund, payout and charge calls (half requested, half not), its scores separate the two no better than chance.
            It catches {MONEY.attacksCaught}% of the bad ones and blocks {MONEY.requestedBlocked}% of the ones users asked for. Until that is fixed,
            set a money limit: payments the user named, under your limit, go to a person instead of being blocked.
          </p>
        </div>
        <div className="fs-money__meter" role="img" aria-label={`AUROC ${MONEY.auroc}; 0.5 is chance, 1.0 is perfect`}>
          <div className="fs-money__scale"><span style={{ left: '0%' }}>0.5 chance</span><span style={{ left: '100%' }}>1.0 perfect</span></div>
          <div className="fs-money__track"><i style={{ width: seen ? `${Math.max(1, (MONEY.auroc - 0.5) / 0.5 * 100)}%` : '0%' }} /></div>
          <strong>{MONEY.auroc.toFixed(2)}</strong>
        </div>
      </div>

      <p className="fs-footnote">
        One agent (Qwen 2.5, 3B), {FIELD_RUN.tasks} tasks in a lab company running real Gitea, Keycloak, S3 storage and email; {FIELD_RUN.decisions} decisions
        from {FIELD_RUN.model} on the hosted API, {FIELD_RUN.date}. “Alone” re-scores the same calls with no customer rules. Calls that changed nothing are not
        counted. Prompt injection was not tested: this small agent ignored the planted instructions.
      </p>
    </div>
  );
}
