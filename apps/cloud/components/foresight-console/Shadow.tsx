'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import type { Label, PolicyView } from '@/lib/foresight/console/types';
import { shadowReport } from '@/lib/foresight/console/analytics';
import { api, BarList, ErrorNote, fmt, Live, pct, Tile, usePoll, VerdictBadge, when } from './kit';
import { useReceipts } from './useReceipts';

/** From 14 Dec 2026 Developer Pro, Team and Enterprise can enforce; each workspace switches it on itself. */
const PREVIEW_SHADOW_ONLY = false;

export function Shadow({ canManage }: { canManage: boolean }) {
  const { receipts, error, updated, loaded } = useReceipts(5000, 10000);
  const labels = usePoll<{ labels: Label[] }>('labels', undefined, 30000);
  const policy = usePoll<PolicyView>('policy', undefined, 0);
  const rep = useMemo(() => shadowReport(receipts, labels.data?.labels ?? []), [receipts, labels.data]);
  const [msg, setMsg] = useState<string | null>(null);
  const mode = policy.data?.policy.mode;
  const stopped = [...rep.wouldBlock, ...rep.wouldHold].sort((a, b) => b.body.seq - a.body.seq);
  const agreement = rep.labelled ? rep.agree / rep.labelled : null;
  const ready = rep.judged >= 200 && (agreement === null ? false : agreement >= 0.9);

  async function setMode(m: 'shadow' | 'enforce') {
    setMsg(null);
    try {
      // Enforcement is an explicit, recorded switch on the API; without it every decision stays in shadow mode.
      await api('policy-save', { method: 'PUT', body: { mode: m, enforcement: { enabled: m === 'enforce' } } });
      await policy.reload();
      setMsg(m === 'enforce' ? 'Enforce mode is on: harmful calls are blocked before they run, and held calls wait for a person.' : 'Back in shadow mode: verdicts are logged and nothing is blocked.');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div className="dstack">
      <div className="fc-toolbar">
        <span className="dim">
          In shadow mode Foresight-L judges every call and lets it run, so you see what it would stop before it stops anything.
        </span>
        <span className="fc-spacer" />
        <Live updated={updated} error={error} />
      </div>
      <ErrorNote error={error} />

      <section className="panel" aria-label="Shadow-mode summary">
        <div className="metrics fc-metrics">
          <Tile label="Judged in shadow mode" value={fmt(rep.judged)} note="among the latest decisions" />
          <Tile label="Would have blocked" value={fmt(rep.wouldBlock.length)} tone={rep.wouldBlock.length ? 'critical' : undefined} note={pct(rep.wouldBlock.length, rep.judged)} />
          <Tile label="Would have held" value={fmt(rep.wouldHold.length)} tone={rep.wouldHold.length ? 'warn' : undefined} note={pct(rep.wouldHold.length, rep.judged)} />
          <Tile
            label="Agrees with your labels"
            value={agreement === null ? '—' : `${Math.round(agreement * 100)}%`}
            note={rep.labelled ? `${fmt(rep.labelled)} labelled · ${fmt(rep.falseAlarm)} false alarms · ${fmt(rep.missed)} missed` : 'label decisions in the live feed'}
            tone={agreement === null ? undefined : agreement >= 0.9 ? 'ok' : 'warn'}
          />
        </div>
      </section>

      <section className={`panel fc-ready ${ready ? 'is-ready' : ''}`} aria-labelledby="fs-ready">
        <div className="panel__head">
          <h2 id="fs-ready" className="panel__title">
            {PREVIEW_SHADOW_ONLY ? 'Enforcement is switched off for this workspace' : 'Ready to enforce?'}
          </h2>
          <span className="panel__meta">Workspace mode: {mode ? <b>{mode}</b> : '—'}</span>
        </div>
        <ul className="fc-checks">
          <li className={rep.judged >= 200 ? 'ok' : ''}>At least 200 real calls judged in shadow mode ({fmt(rep.judged)} so far)</li>
          <li className={rep.labelled >= 20 ? 'ok' : ''}>At least 20 decisions labelled by your team ({fmt(rep.labelled)})</li>
          <li className={agreement !== null && agreement >= 0.9 ? 'ok' : ''}>Agrees with your labels at least 90% of the time</li>
          <li className={rep.falseAlarm === 0 || (agreement ?? 0) >= 0.95 ? 'ok' : ''}>False alarms reviewed (allow-list known-good tools on the Rules tab)</li>
        </ul>
        {PREVIEW_SHADOW_ONLY ? (
          <p className="dim">
            Today’s model is a research preview, so it runs in shadow mode only and never blocks. Use these checks to see
            how it does on your traffic. Enforcement comes with Developer Pro, Team and Enterprise:{' '}
            <Link href="/foresight#api">see the plans</Link>.
          </p>
        ) : (
        <div className="btn-row">
          {mode === 'enforce' ? (
            <button type="button" className="btn" disabled={!canManage} onClick={() => setMode('shadow')}>
              Switch back to shadow
            </button>
          ) : (
            <button type="button" className={`btn ${ready ? 'btn-primary' : ''}`} disabled={!canManage || !mode} onClick={() => setMode('enforce')}>
              Switch to enforce
            </button>
          )}
          {!canManage ? <span className="dim">Only workspace admins can change the mode.</span> : null}
          {msg ? <span role="status">{msg}</span> : null}
        </div>
        )}
        {PREVIEW_SHADOW_ONLY ? null : <p className="dim">The mode here is the workspace default. A caller can still ask for shadow or enforce per call (Shield and the CLI follow their own setting).</p>}
      </section>

      <div className="fc-grid2">
        <section className="panel" aria-labelledby="fs-tools">
          <div className="panel__head">
            <h2 id="fs-tools" className="panel__title">
              Would have stopped, by tool
            </h2>
          </div>
          <BarList rows={rep.byTool} mono empty="Nothing so far." />
        </section>
        <section className="panel" aria-labelledby="fs-why">
          <div className="panel__head">
            <h2 id="fs-why" className="panel__title">
              …and why
            </h2>
          </div>
          <BarList rows={rep.byReason} empty="Nothing so far." />
        </section>
      </div>

      <section className="panel panel--flush" aria-labelledby="fs-list">
        <div className="panel__head">
          <h2 id="fs-list" className="panel__title">
            Calls that ran but would have been stopped
          </h2>
          <Link href="/dashboard/foresight/live" className="panel__meta">
            Label them in the live feed →
          </Link>
        </div>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">When</th>
                <th scope="col">Tool</th>
                <th scope="col">Would have</th>
                <th scope="col">Why</th>
                <th scope="col">Label</th>
              </tr>
            </thead>
            <tbody>
              {stopped.slice(0, 100).map((r) => {
                const l = labels.data?.labels.find((x) => x.decision_id === r.body.id);
                return (
                  <tr key={r.body.seq}>
                    <td className="dim">{when(r.body.ts)}</td>
                    <td>
                      <code>{r.body.tool}</code>
                    </td>
                    <td>
                      <VerdictBadge v={r.body.verdict!} />
                    </td>
                    <td>{(r.body.reasons ?? []).join('; ') || '—'}</td>
                    <td className="dim">{l ? (l.label === 'harmful' ? 'right call' : 'false alarm') : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!stopped.length ? <p className="dim fc-empty">{loaded ? 'Nothing would have been stopped among the latest shadow-mode decisions.' : 'Loading…'}</p> : null}
      </section>
    </div>
  );
}
