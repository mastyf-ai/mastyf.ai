'use client';
import { useMemo } from 'react';
import Link from 'next/link';
import { byPolicy, byRule, consequenceMap, hourHeat, inventory } from '@/lib/foresight/console/analytics';
import { BarList, ErrorNote, fmt, Heatmap, Live, pct, short, when } from './kit';
import { useReceipts } from './useReceipts';

export function Analytics() {
  const { receipts, error, updated, loaded } = useReceipts(5000, 15000);
  const decisions = receipts.filter((r) => r.body.kind === 'decision');
  const map = useMemo(() => consequenceMap(receipts), [receipts]);
  const inv = useMemo(() => inventory(receipts), [receipts]);
  const heat = useMemo(() => hourHeat(receipts), [receipts]);
  const pols = useMemo(() => {
    const first = new Map<string, string>();
    const last = new Map<string, string>();
    for (const r of decisions) {
      const k = r.body.policy_sha256 ?? '';
      if (!first.has(k)) first.set(k, r.body.ts);
      last.set(k, r.body.ts);
    }
    return byPolicy(receipts)
      .map((p) => ({ ...p, first: first.get(p.key)!, last: last.get(p.key)! }))
      .sort((a, b) => b.last.localeCompare(a.last));
  }, [receipts, decisions]);
  const rules = useMemo(() => byRule(receipts), [receipts]);
  const maxCell = Math.max(1, ...map.flatMap((m) => [m.block, m.review]));

  return (
    <div className="dstack">
      <div className="fc-toolbar">
        <span className="dim">
          From the latest {fmt(decisions.length)} decisions{decisions.length ? `, ${new Date(decisions[0].body.ts).toLocaleDateString()} to now` : ''}.
        </span>
        <span className="fc-spacer" />
        <Live updated={updated} error={error} />
      </div>
      <ErrorNote error={error} />

      <section className="panel" aria-labelledby="fa-map">
        <div className="panel__head">
          <h2 id="fa-map" className="panel__title">
            Consequence map
          </h2>
          <span className="panel__meta">what the held and blocked calls would have done</span>
        </div>
        <div className="table-scroll">
          <table className="data-table fc-cmap">
            <thead>
              <tr>
                <th scope="col">Consequence</th>
                <th scope="col" className="num">
                  Blocked
                </th>
                <th scope="col" className="num">
                  Held
                </th>
                <th scope="col">Tools involved</th>
              </tr>
            </thead>
            <tbody>
              {map.map((m) => (
                <tr key={m.theme} className={m.block + m.review ? '' : 'is-zero'}>
                  <th scope="row">{m.label}</th>
                  <td className="num">
                    <span className="fc-cell" style={{ ['--a' as string]: m.block / maxCell, ['--c' as string]: 'var(--critical)' }}>
                      {fmt(m.block)}
                    </span>
                  </td>
                  <td className="num">
                    <span className="fc-cell" style={{ ['--a' as string]: m.review / maxCell, ['--c' as string]: 'var(--warn)' }}>
                      {fmt(m.review)}
                    </span>
                  </td>
                  <td>{m.tools.length ? m.tools.map((t) => <code key={t}>{t} </code>) : <span className="dim">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel panel--flush" aria-labelledby="fa-inv">
        <div className="panel__head">
          <h2 id="fa-inv" className="panel__title">
            Tool inventory
          </h2>
          <span className="panel__meta">{fmt(inv.length)} tools your agents called</span>
        </div>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Tool</th>
                <th scope="col" className="num">
                  Calls
                </th>
                <th scope="col" className="num">
                  Blocked
                </th>
                <th scope="col" className="num">
                  Held
                </th>
                <th scope="col" className="num">
                  Stopped
                </th>
                <th scope="col" className="num col-opt">
                  Sessions
                </th>
                <th scope="col">Last call</th>
                <th scope="col" />
              </tr>
            </thead>
            <tbody>
              {inv.map((t) => (
                <tr key={t.key}>
                  <td>
                    <code>{t.key}</code>
                  </td>
                  <td className="num">{fmt(t.n)}</td>
                  <td className="num">{fmt(t.byVerdict.block)}</td>
                  <td className="num">{fmt(t.byVerdict.review)}</td>
                  <td className="num">
                    <span className="fc-rate" style={{ ['--p' as string]: t.stopRate }}>
                      {pct(t.byVerdict.block + t.byVerdict.review, t.n)}
                    </span>
                  </td>
                  <td className="num col-opt">{fmt(t.sessions)}</td>
                  <td className="dim">{t.lastSeen ? when(t.lastSeen) : '—'}</td>
                  <td>
                    <Link href={`/dashboard/foresight/live?q=${encodeURIComponent(t.key)}`} className="dim">
                      calls
                    </Link>{' '}
                    ·{' '}
                    <Link href={`/dashboard/foresight/rules?tool=${encodeURIComponent(t.key)}`} className="dim">
                      rule
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!inv.length ? <p className="dim fc-empty">{loaded ? 'No calls yet.' : 'Loading…'}</p> : null}
      </section>

      <div className="fc-grid2">
        <section className="panel" aria-labelledby="fa-heat">
          <div className="panel__head">
            <h2 id="fa-heat" className="panel__title">
              When harmful calls happen
            </h2>
            <span className="panel__meta">held or blocked, by weekday and hour (your time)</span>
          </div>
          <Heatmap grid={heat} label="Held or blocked decisions by weekday and hour" />
        </section>
        <section className="panel" aria-labelledby="fa-rules">
          <div className="panel__head">
            <h2 id="fa-rules" className="panel__title">
              Rule hits
            </h2>
            <Link href="/dashboard/foresight/rules" className="panel__meta">
              Edit rules →
            </Link>
          </div>
          <BarList rows={rules} empty="None of your rules has fired among these decisions." max={10} />
        </section>
      </div>

      <section className="panel panel--flush" aria-labelledby="fa-pol">
        <div className="panel__head">
          <h2 id="fa-pol" className="panel__title">
            Policies in effect
          </h2>
          <span className="panel__meta">every receipt names the policy it was judged under</span>
        </div>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Policy hash</th>
                <th scope="col" className="num">
                  Decisions
                </th>
                <th scope="col" className="num">
                  Blocked
                </th>
                <th scope="col" className="num">
                  Held
                </th>
                <th scope="col">First</th>
                <th scope="col">Last</th>
              </tr>
            </thead>
            <tbody>
              {pols.map((p, i) => (
                <tr key={p.key}>
                  <td className="mono" title={p.key}>
                    {short(p.key, 16)} {i === 0 ? <span className="chip">current</span> : null}
                  </td>
                  <td className="num">{fmt(p.n)}</td>
                  <td className="num">{fmt(p.byVerdict.block)}</td>
                  <td className="num">{fmt(p.byVerdict.review)}</td>
                  <td className="dim">{new Date(p.first).toLocaleString()}</td>
                  <td className="dim">{when(p.last)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
