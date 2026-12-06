import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import type { ForesightShadowSummary } from '@/lib/growth/foresight-shadow';
import { formatCount, formatDateTime, timeAgo } from '@/lib/format';

/**
 * Foresight-L's after-the-fact verdicts on a free workspace's allowed calls: what it would have blocked
 * or held, and why. Judged on the redacted summaries this page already holds, never blocking.
 */
export function ForesightShadowPanel({ summary }: { summary: ForesightShadowSummary }) {
  return (
    <section className="panel" id="foresight-shadow" aria-labelledby="foresight-shadow-title">
      <div className="panel__head">
        <h2 id="foresight-shadow-title" className="panel__title">
          What Foresight-L would have stopped
        </h2>
        <span className="panel__meta">
          {formatCount(summary.used)} of {formatCount(summary.cap)} free verdicts used this month
        </span>
      </div>
      <p className="dim">
        Foresight-L judges each allowed call with the calls before it in the same session, and says what it would
        have done and why. Here it reads only the redacted summaries on this page, so it sees less than it does when
        it runs in front of your agents; it never blocks anything here.
      </p>
      <div className="metrics">
        <div className="metric">
          <span className="metric__label">Allowed calls judged (7 days)</span>
          <span className="metric__value">{formatCount(summary.judged)}</span>
        </div>
        <div className="metric">
          <span className="metric__label">Would have blocked</span>
          <span className="metric__value">{formatCount(summary.wouldBlockTotal)}</span>
        </div>
        <div className="metric">
          <span className="metric__label">Would have held for review</span>
          <span className="metric__value">{formatCount(summary.wouldReviewTotal)}</span>
        </div>
      </div>

      {summary.catches.length > 0 ? (
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">When</th>
                <th scope="col">Call your rules allowed</th>
                <th scope="col">Foresight-L</th>
                <th scope="col" className="col-opt">
                  Why
                </th>
              </tr>
            </thead>
            <tbody>
              {summary.catches.map((c) => (
                <tr key={c.eventId}>
                  <td className="dim" title={formatDateTime(c.occurredAt) ?? undefined}>
                    {timeAgo(c.occurredAt)}
                  </td>
                  <td>
                    <code>{c.tool}</code> on {c.server}
                    {c.agent ? <span className="cell-sub">{c.agent}</span> : null}
                    {c.snippet ? <span className="cell-sub activity-snippet">{c.snippet}</span> : null}
                  </td>
                  <td>
                    <span className={`verdict verdict--${c.verdict === 'block' ? 'block' : 'flag'}`}>{c.verdict === 'block' ? 'Block' : 'Hold'}</span>
                    {c.risk ? <span className="cell-sub">{c.risk} risk</span> : null}
                  </td>
                  <td className="col-opt">{c.reasons.length ? c.reasons.join('; ') : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="dim shadow-none">
          {summary.judged > 0
            ? 'Nothing Foresight-L would have stopped so far. It keeps judging new calls until the monthly allowance is used.'
            : summary.used >= summary.cap
              ? 'This month’s free verdicts are used. They start again on the 1st.'
              : 'Verdicts appear here within a minute of new calls arriving.'}
        </p>
      )}

      <div className="shadow-cta">
        <Link href="/pricing" className="btn btn-primary">
          Block these before they run: Developer Pro
          <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
        </Link>
        <Link href="/foresight" className="btn">
          How Foresight-L judges
        </Link>
      </div>
    </section>
  );
}
