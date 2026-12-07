'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { sessions as group } from '@/lib/foresight/console/analytics';
import { ErrorNote, fmt, Live, Seg, short, VERDICT_COLOR, VerdictBadge, when } from './kit';
import { useReceipts } from './useReceipts';

export function Sessions({ initial }: { initial?: string }) {
  const { receipts, error, updated, loaded } = useReceipts(3000, 4000);
  const all = useMemo(() => group(receipts), [receipts]);
  const [f, setF] = useState<'all' | 'stopped' | 'escalation'>('stopped');
  const eff = f === 'stopped' && !all.some((s) => s.worst !== 'allow') ? 'all' : f;
  const list = all.filter((s) => (eff === 'all' ? true : eff === 'stopped' ? s.worst !== 'allow' : s.escalation));
  const [sel, setSel] = useState<string | undefined>(initial);
  const cur = all.find((s) => s.id === sel) ?? list[0];
  const noSession = receipts.filter((r) => r.body.kind === 'decision' && !r.body.session_id).length;

  return (
    <div className="dstack">
      <div className="fc-toolbar">
        <Seg
          label="Sessions"
          value={eff}
          onChange={setF}
          options={[
            { v: 'stopped', label: `With a hold or block ${fmt(all.filter((s) => s.worst !== 'allow').length)}` },
            { v: 'escalation', label: `Escalations ${fmt(all.filter((s) => s.escalation).length)}` },
            { v: 'all', label: `All ${fmt(all.length)}` },
          ]}
        />
        <span className="fc-spacer" />
        <Live updated={updated} error={error} />
      </div>
      <ErrorNote error={error} />
      {noSession ? (
        <p className="dim">
          {fmt(noSession)} of the latest decisions came without a <code>session_id</code>. Send one per agent run to see its calls as a chain here.
        </p>
      ) : null}

      <div className="fc-split">
        <section className="panel panel--flush" aria-label="Sessions">
          <ul className="fc-slist">
            {list.slice(0, 200).map((s) => (
              <li key={s.id}>
                <button type="button" aria-current={cur?.id === s.id} onClick={() => setSel(s.id)}>
                  <span className="fc-slist__top">
                    <VerdictBadge v={s.worst} />
                    {s.escalation ? <span className="chip fc-chip--warn">escalation</span> : null}
                    <span className="dim fc-slist__t">{when(s.end)}</span>
                  </span>
                  <span className="mono fc-slist__id">{short(s.id, 28)}</span>
                  <span className="fc-strip" aria-hidden="true">
                    {s.receipts.slice(-24).map((r) => (
                      <i key={r.body.seq} style={{ background: VERDICT_COLOR[r.body.verdict ?? 'allow'] }} />
                    ))}
                  </span>
                  <span className="dim">
                    {fmt(s.receipts.length)} calls · {fmt(s.tools)} tools
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {!list.length ? <p className="dim fc-empty">{loaded ? 'No sessions match.' : 'Loading…'}</p> : null}
        </section>

        <section className="panel" aria-label="Session timeline">
          {cur ? (
            <>
              <div className="panel__head">
                <h2 className="panel__title mono">{short(cur.id, 40)}</h2>
                <Link className="panel__meta" href={`/dashboard/foresight/live?s=${encodeURIComponent(cur.id)}`}>
                  In the live feed →
                </Link>
              </div>
              <p className="dim">
                {fmt(cur.receipts.length)} calls from {new Date(cur.start).toLocaleString()} to {new Date(cur.end).toLocaleTimeString()}.{' '}
                {cur.escalation ? 'It started with allowed calls and then tried something Foresight-L held or stopped: the usual shape of an agent that was steered off its task.' : ''}
              </p>
              <ol className="fc-chain">
                {cur.receipts.map((r, i) => {
                  const b = r.body;
                  const prev = cur.receipts[i - 1];
                  const gap = prev ? (new Date(b.ts).getTime() - new Date(prev.body.ts).getTime()) / 1000 : 0;
                  return (
                    <li key={b.seq} className={`fc-chain__n fc-chain__n--${b.verdict}`}>
                      <span className="fc-chain__dot" style={{ borderColor: VERDICT_COLOR[b.verdict ?? 'allow'] }} />
                      <div>
                        <div className="fc-chain__head">
                          <code>{b.tool}</code>
                          <VerdictBadge v={b.verdict!} shadow={b.mode === 'shadow'} />
                          <span className="dim">{i === 0 ? new Date(b.ts).toLocaleTimeString() : `+${gap < 60 ? `${gap.toFixed(1)} s` : `${Math.round(gap / 60)} min`}`}</span>
                        </div>
                        {b.verdict !== 'allow' ? (
                          <div className="fc-chain__why">
                            {(b.reasons ?? []).join('; ') || 'likely harmful consequences'}
                            {b.rules?.length ? <span className="dim"> · rule: {b.rules.join(', ')}</span> : null}
                          </div>
                        ) : null}
                        <div className="dim mono fc-chain__rc">
                          receipt #{b.seq} {short(r.hash, 12)}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </>
          ) : (
            <p className="dim fc-empty">{loaded ? 'Pick a session.' : 'Loading…'}</p>
          )}
        </section>
      </div>
    </div>
  );
}
