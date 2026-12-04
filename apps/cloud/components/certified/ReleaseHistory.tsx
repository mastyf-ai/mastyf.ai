/**
 * Score per release, and what changed in the latest release against the one before it.
 */
import type { HistoryPoint, ReleaseEvent } from '@/lib/certified-store';

function shortVersion(v: string) {
  return v.startsWith('sha256:') ? v.slice(7, 19) : v;
}

function Timeline({ points }: { points: HistoryPoint[] }) {
  const W = 640;
  const H = 180;
  const pad = { l: 34, r: 14, t: 14, b: 28 };
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const x = (i: number) => pad.l + (points.length === 1 ? iw / 2 : (i / (points.length - 1)) * iw);
  const y = (s: number) => pad.t + ih - (s / 100) * ih;
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.score).toFixed(1)}`).join(' ');
  return (
    <svg className="history-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Score by release: ${points.map((p) => `${shortVersion(p.version)} ${p.score}`).join(', ')}`}>
      {[0, 50, 100].map((t) => (
        <g key={t}>
          <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} className="history-grid" />
          <text x={pad.l - 8} y={y(t) + 4} textAnchor="end" className="history-axis">{t}</text>
        </g>
      ))}
      <path d={path} className="history-line" />
      {points.map((p, i) => (
        <g key={p.version} className="history-point">
          <circle cx={x(i)} cy={y(p.score)} r={14} className="history-hit">
            <title>{`${shortVersion(p.version)}: ${p.score}/100 (${p.grade})${p.scanTier === 'live' ? ', live-probed' : ''}, scored ${p.computedAt.slice(0, 10)}`}</title>
          </circle>
          <circle cx={x(i)} cy={y(p.score)} r={4.5} className="history-dot" />
        </g>
      ))}
      {points.length > 0 ? (
        <>
          <text x={x(0)} y={H - 8} textAnchor={points.length === 1 ? 'middle' : 'start'} className="history-axis">{shortVersion(points[0]!.version)}</text>
          {points.length > 1 ? (
            <text x={x(points.length - 1)} y={H - 8} textAnchor="end" className="history-axis">{shortVersion(points[points.length - 1]!.version)}</text>
          ) : null}
        </>
      ) : null}
    </svg>
  );
}

export function ReleaseHistory({ history, change }: { history: HistoryPoint[]; change: ReleaseEvent | null }) {
  const d = change?.diff;
  return (
    <section className="score-report-card card-elevated" id="history">
      <h2 className="score-section-title">Releases</h2>
      {history.length > 1 ? (
        <>
          <p className="score-section-lead">Score of each release we have scored ({history.length}). Hover a point for details.</p>
          <Timeline points={history} />
        </>
      ) : (
        <p className="score-section-lead">This is the first release we have scored. Each new release is scored nightly and compared with this one.</p>
      )}
      {d ? (
        <div className={`release-diff ${change!.worsened ? 'release-diff-worse' : ''}`}>
          <h3 className="score-report-subtitle">
            What changed since {shortVersion(d.fromVersion)}
            {d.scoreDelta !== null ? <span className={`release-delta ${d.scoreDelta < 0 ? 'neg' : d.scoreDelta > 0 ? 'pos' : ''}`}>{d.scoreDelta > 0 ? '+' : ''}{d.scoreDelta}</span> : null}
          </h3>
          {d.reasons.length ? (
            <ul className="release-reasons">{d.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
          ) : (
            <p className="certified-meta">Nothing got worse.</p>
          )}
          <dl className="live-behaviour">
            <dt>Dependencies</dt>
            <dd>
              {d.dependencies.added.length + d.dependencies.removed.length + d.dependencies.changed.length === 0
                ? 'Unchanged'
                : [
                    d.dependencies.added.length ? `added ${d.dependencies.added.join(', ')}` : '',
                    d.dependencies.removed.length ? `removed ${d.dependencies.removed.join(', ')}` : '',
                    d.dependencies.changed.length ? `changed ${d.dependencies.changed.slice(0, 6).join(', ')}${d.dependencies.changed.length > 6 ? ` and ${d.dependencies.changed.length - 6} more` : ''}` : '',
                  ].filter(Boolean).join('; ')}
            </dd>
            <dt>Tools</dt>
            <dd>
              {!d.tools.compared
                ? 'Not compared yet (both releases need a live probe)'
                : d.tools.added.length + d.tools.removed.length + d.tools.redefined.length === 0
                  ? 'Same tools, same definitions'
                  : [
                      d.tools.added.length ? `added ${d.tools.added.map((t) => `${t.name} (${t.risk})`).join(', ')}` : '',
                      d.tools.removed.length ? `removed ${d.tools.removed.join(', ')}` : '',
                      d.tools.redefined.length ? `definition changed: ${d.tools.redefined.join(', ')}` : '',
                    ].filter(Boolean).join('; ')}
            </dd>
            <dt>Serious findings</dt>
            <dd>
              {d.findings.introduced.length || d.findings.resolved.length
                ? [
                    d.findings.introduced.length ? `new: ${d.findings.introduced.join('; ')}` : '',
                    d.findings.resolved.length ? `fixed: ${d.findings.resolved.join('; ')}` : '',
                  ].filter(Boolean).join(' · ')
                : 'None new, none fixed'}
            </dd>
          </dl>
        </div>
      ) : null}
    </section>
  );
}
