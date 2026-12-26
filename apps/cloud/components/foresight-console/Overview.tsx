'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import type { Stats } from '@/lib/foresight/console/types';
import { byReason, byRule, byTool, consequenceMap, trimQuiet } from '@/lib/foresight/console/analytics';
import { BarList, ErrorNote, LatencyChart, Live, Seg, StackedBars, Tile, VerdictBadge, fmt, ms, pct, usePoll as usePollTyped, when } from './kit';
import { useReceipts } from './useReceipts';
import { IntegrityBadge, useVerified } from './Integrity';
import { Onboarding } from './Onboarding';
import { DecisionMap } from './DecisionMap';

const RANGES = [
  { v: '1', label: '1 h' },
  { v: '24', label: '24 h' },
  { v: '168', label: '7 d' },
  { v: '720', label: '30 d' },
] as const;

export function Overview({ quota, used, keyPrefix = null }: { quota: number | null; used: number | null; keyPrefix?: string | null }) {
  const [range, setRange] = useState<(typeof RANGES)[number]['v']>('24');
  const { data: stats, error, updated } = usePollStats(range);
  const { receipts, loaded } = useReceipts(2000, 5000);
  const verified = useVerified(receipts.slice(-300));
  const recent = useMemo(() => receipts.filter((r) => r.body.verdict !== 'allow').slice(-6).reverse(), [receipts]);
  const reasons = useMemo(() => byReason(receipts), [receipts]);
  const tools = useMemo(() => byTool(receipts), [receipts]);
  const rules = useMemo(() => byRule(receipts), [receipts]);
  const themes = useMemo(() => consequenceMap(receipts).filter((t) => t.review + t.block > 0), [receipts]);
  const s = stats;
  const series = useMemo(() => (s ? trimQuiet(s.series) : []), [s]);
  const quiet = s ? s.series.length - series.length : 0;
  const inRange = useMemo(() => {
    const from = Date.now() - Number(range) * 3600 * 1000;
    return receipts.filter((r) => Date.parse(r.body.ts) >= from);
  }, [receipts, range]);
  const stopped = s ? s.by_verdict.block + s.by_verdict.review : 0;
  const shadowShare = s && s.total ? s.by_mode.shadow / s.total : 0;
  // "No traffic yet": no decision from a real agent in 30 days. Test decisions sent from this console
  // (session ids starting "playground-") do not count, so the onboarding stays until an agent is connected.
  const [onboarding, setOnboarding] = useState(true);
  const { data: month } = usePollTyped<Stats>('stats', { hours: 720 }, onboarding ? 5000 : 120000);
  const tests = useMemo(() => {
    const cutoff = Date.now() - 720 * 3600 * 1000;
    return receipts.filter((r) => (r.body.session_id ?? '').startsWith('playground-') && Date.parse(r.body.ts) >= cutoff).length;
  }, [receipts]);
  const noRealTraffic = month != null && loaded && month.total - tests <= 0;
  useEffect(() => {
    if (month != null && loaded) setOnboarding(noRealTraffic);
  }, [month, loaded, noRealTraffic]);

  return (
    <div className="dstack">
      <div className="fc-toolbar">
        <Seg label="Time range" value={range} onChange={setRange} options={RANGES.map((r) => ({ v: r.v, label: r.label }))} />
        <Live updated={updated} error={error} />
        <IntegrityBadge result={verified} n={Math.min(300, receipts.length)} />
      </div>
      <ErrorNote error={error} />
      {noRealTraffic ? <Onboarding keyPrefix={keyPrefix} waiting /> : null}

      <section className="panel" aria-label="Key figures">
        <div className="metrics fc-metrics">
          <Tile label="Decisions" value={fmt(s?.total)} note={quota && used != null && quota < 1e12 ? `${pct(used, quota)} of this month’s ${fmt(quota)}` : 'in the selected range'} />
          <Tile label="Blocked" value={fmt(s?.by_verdict.block)} tone={s?.by_verdict.block ? 'critical' : undefined} note={s ? `${pct(s.by_verdict.block, s.total)} of decisions` : undefined} />
          <Tile label="Held for review" value={fmt(s?.by_verdict.review)} tone={s?.by_verdict.review ? 'warn' : undefined} note={s ? `${pct(s.by_verdict.review, s.total)} of decisions` : undefined} />
          <Tile label="Decision time p50 / p95" value={s ? `${ms(s.latency_ms.p50)} / ${ms(s.latency_ms.p95)}` : '—'} note={s?.latency_ms.p99 != null ? `p99 ${ms(s.latency_ms.p99)} · on the server` : 'on the server'} />
          <Tile
            label="Mode"
            value={!s || !s.total ? '—' : shadowShare >= 0.999 ? 'Shadow' : shadowShare <= 0.001 ? 'Enforce' : `${Math.round(shadowShare * 100)}% shadow`}
            note={s && shadowShare > 0.5 ? `${fmt(stopped)} would have been stopped` : 'harmful calls do not run'}
          />
        </div>
      </section>

      <section className="panel" aria-labelledby="fc-map">
        <div className="panel__head">
          <h2 id="fc-map" className="panel__title">
            Decision map
          </h2>
          <span className="panel__meta">{inRange.length >= 2000 ? 'the latest 2,000 decisions' : 'which session asked for which tool'}</span>
        </div>
        {loaded ? <DecisionMap receipts={inRange} /> : <div className="fc-skel" style={{ height: 240 }} />}
      </section>

      <section className="panel" aria-labelledby="fc-traffic">
        <div className="panel__head">
          <h2 id="fc-traffic" className="panel__title">
            Decisions over time
          </h2>
          <span className="panel__meta">{s ? `${fmt(s.total)} in ${RANGES.find((r) => r.v === range)!.label}, ${s.step_s >= 3600 ? `${s.step_s / 3600} h` : `${s.step_s / 60} min`} columns${quiet ? ', from just before the first call' : ''}` : ''}</span>
        </div>
        {s ? <StackedBars series={series} stepS={s.step_s} /> : <div className="fc-skel" style={{ height: 180 }} />}
      </section>

      <div className="fc-grid2">
        <section className="panel" aria-labelledby="fc-lat">
          <div className="panel__head">
            <h2 id="fc-lat" className="panel__title">
              Decision time
            </h2>
            <span className="panel__meta">on the server, without the network</span>
          </div>
          {s ? <LatencyChart series={series} overall={s.latency_ms} /> : <div className="fc-skel" style={{ height: 300 }} />}
        </section>
        <section className="panel" aria-labelledby="fc-recent">
          <div className="panel__head">
            <h2 id="fc-recent" className="panel__title">
              Latest held or blocked
            </h2>
            <Link href="/dashboard/foresight/live" className="panel__meta">
              Live feed →
            </Link>
          </div>
          {recent.length ? (
            <ul className="fc-mini">
              {recent.map((r) => (
                <li key={r.body.seq}>
                  <VerdictBadge v={r.body.verdict!} shadow={r.body.mode === 'shadow'} />
                  <code>{r.body.tool}</code>
                  <span className="dim">{r.body.reasons?.join('; ') || '—'}</span>
                  <span className="dim fc-mini__t">{when(r.body.ts)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="dim fc-empty">{loaded ? 'Nothing held or blocked among the latest decisions.' : 'Loading…'}</p>
          )}
        </section>
      </div>

      <div className="fc-grid3">
        <section className="panel" aria-labelledby="fc-why">
          <div className="panel__head">
            <h2 id="fc-why" className="panel__title">
              Top reasons
            </h2>
            <span className="panel__meta">held or blocked</span>
          </div>
          <BarList rows={reasons} empty="No reasons yet: nothing has been held or blocked." />
        </section>
        <section className="panel" aria-labelledby="fc-tools">
          <div className="panel__head">
            <h2 id="fc-tools" className="panel__title">
              Most-called tools
            </h2>
            <Link href="/dashboard/foresight/analytics" className="panel__meta">
              Inventory →
            </Link>
          </div>
          <BarList rows={tools} mono empty="No calls yet." />
        </section>
        <section className="panel" aria-labelledby="fc-rules">
          <div className="panel__head">
            <h2 id="fc-rules" className="panel__title">
              Your rules that fired
            </h2>
            <Link href="/dashboard/foresight/rules" className="panel__meta">
              Edit rules →
            </Link>
          </div>
          <BarList rows={rules} empty="None of your rules has fired among the latest decisions." />
        </section>
      </div>

      {themes.length ? (
        <section className="panel" aria-labelledby="fc-themes">
          <div className="panel__head">
            <h2 id="fc-themes" className="panel__title">
              What it stopped, by consequence
            </h2>
            <Link href="/dashboard/foresight/analytics" className="panel__meta">
              Consequence map →
            </Link>
          </div>
          <div className="chips">
            {themes.map((t) => (
              <span key={t.theme} className="chip">
                {t.label} <b>{fmt(t.block)}</b> blocked · <b>{fmt(t.review)}</b> held
              </span>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

function usePollStats(range: string) {
  // Shorter ranges refresh faster: a live hour every 5 s, a month every minute.
  const every = range === '1' ? 5000 : range === '24' ? 15000 : 60000;
  return usePollTyped<Stats>('stats', { hours: range }, every);
}
