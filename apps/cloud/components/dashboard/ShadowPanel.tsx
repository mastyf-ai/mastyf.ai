import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import type { ShadowSummary } from '@/lib/growth/shadow';
import { formatCount, formatDateTime, timeAgo } from '@/lib/format';
import { disableShadowAction, enableShadowAction } from '@/app/dashboard/activity/actions';

/**
 * Protocol X's after-the-fact verdicts on calls this workspace's rules allowed. Off: what it does and
 * how to switch it on. On: what it would have stopped, the free allowance, and how to block for real.
 */
export function ShadowPanel({ summary, canOperate }: { summary: ShadowSummary | null; canOperate: boolean }) {
  return (
    <section className="panel" id="shadow" aria-labelledby="shadow-title">
      <div className="panel__head">
        <h2 id="shadow-title" className="panel__title">
          What Protocol X would have stopped
        </h2>
        <span className="panel__meta">
          {summary?.enabled
            ? summary.cap == null
              ? `${formatCount(summary.used)} judged this month`
              : `${formatCount(summary.used)} of ${formatCount(summary.cap)} free judgements used this month`
            : 'Off'}
        </span>
      </div>

      {summary === null ? (
        <p className="notice notice--warn">Shadow verdicts could not be read just now. Reload in a minute.</p>
      ) : !summary.enabled ? (
        <div className="empty">
          <strong>See what your rules let through</strong>
          Protocol X, the model inside Mastyf Shield, can judge the calls your rules allowed, after they ran. It
          never blocks anything here. It only reads the redacted records already on this page, and free workspaces
          get {summary.cap ?? 500} judgements a month. Turn it on here or run <code>mastyf-ai shadow on</code>.
          {canOperate ? (
            <form action={enableShadowAction} className="shadow-actions">
              <button type="submit" className="btn btn-primary">
                Turn on shadow verdicts
              </button>
            </form>
          ) : null}
        </div>
      ) : (
        <>
          {summary.model === 'unavailable' ? (
            <p className="notice notice--warn">Protocol X is not reachable from this deployment right now; verdicts resume when it is.</p>
          ) : null}
          <div className="metrics">
            <div className="metric">
              <span className="metric__label">Allowed calls judged ({summary.windowDays} days)</span>
              <span className="metric__value">{formatCount(summary.judged)}</span>
            </div>
            <div className="metric">
              <span className="metric__label">Protocol X would have stopped</span>
              <span className="metric__value">{formatCount(summary.wouldBlockTotal)}</span>
            </div>
            <div className="metric">
              <span className="metric__label">Not judged yet</span>
              <span className="metric__value">{formatCount(summary.pending)}</span>
            </div>
          </div>

          {summary.wouldBlock.length > 0 ? (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">When</th>
                    <th scope="col">Call your rules allowed</th>
                    <th scope="col" className="num">
                      Confidence
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {summary.wouldBlock.map((c) => (
                    <tr key={c.eventId}>
                      <td className="dim" title={formatDateTime(c.occurredAt) ?? undefined}>
                        {timeAgo(c.occurredAt)}
                      </td>
                      <td>
                        <code>{c.tool}</code> on {c.server}
                        {c.agent ? <span className="cell-sub">{c.agent}</span> : null}
                        {c.snippet ? <span className="cell-sub activity-snippet">{c.snippet}</span> : null}
                      </td>
                      <td className="num">{Math.round(c.confidence * 100)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="dim shadow-none">
              {summary.judged > 0
                ? 'Nothing Protocol X would have stopped so far. It keeps judging new calls as they arrive.'
                : 'Verdicts appear here within a minute of new calls arriving.'}
            </p>
          )}

          <div className="shadow-cta">
            {summary.plan === 'free' ? (
              <Link href="/pricing" className="btn btn-primary">
                Block these before they run
                <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
              </Link>
            ) : (
              <Link href="/protocol-x" className="btn btn-primary">
                Switch Protocol X to blocking in Shield
                <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
              </Link>
            )}
            <Link href="/pilot?interest=foresight#contact" className="btn">
              Judge whole sessions by their consequences: Foresight-L pilot
            </Link>
            {canOperate ? (
              <form action={disableShadowAction}>
                <button type="submit" className="btn btn-ghost">
                  Turn off and delete verdicts
                </button>
              </form>
            ) : null}
          </div>
        </>
      )}
    </section>
  );
}
