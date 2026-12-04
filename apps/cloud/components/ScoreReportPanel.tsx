import type { ImprovementAction, PublishableIssue, PublishableScoreReport } from '@/lib/score-report';
import { CODE_SCAN_CATEGORIES, type AttackProbe } from '@/lib/package-data-merge';
import { fileUrl, parsePackageId } from '@/lib/package-ref';

type Props = {
  report: PublishableScoreReport;
  probe?: AttackProbe;
  version?: string;
  packageId?: string;
};

const TRIAGE_LABEL: Record<string, string> = {
  'confirmed-pattern': 'scored',
  'expected-capability': 'not scored: expected capability',
  'likely-false-positive': 'not scored: likely false positive',
};

const SEV_CLASS: Record<string, string> = {
  critical: 'issue-critical',
  high: 'issue-high',
  medium: 'issue-medium',
  low: 'issue-low',
  info: 'issue-info',
};

const PRIORITY_LABEL: Record<string, string> = {
  immediate: 'Fix now',
  high: 'High priority',
  medium: 'Recommended',
  low: 'Nice to have',
};

function scoreClass(score: number): string {
  if (score >= 70) return 'good';
  if (score >= 40) return 'warn';
  return 'bad';
}

export function ScoreReportPanel({ report, probe, version, packageId }: Props) {
  const ref = packageId ? parsePackageId(packageId) : null;
  const categories = report.categories ?? [];
  const issues = report.issues ?? [];
  const actions = report.improvementActions ?? [];

  return (
    <div className="score-report">
      <section className="score-report-card card-elevated">
        <h2 className="score-section-title">Why this score?</h2>
        <p className="score-report-summary">{report.summaryPlainEnglish}</p>

        <h3 className="score-report-subtitle">How the {report.overallScore}/100 is calculated</h3>
        <div className="score-table-wrap">
          <table className="score-table">
            <thead>
              <tr>
                <th>Category</th>
                <th>Score</th>
                <th>Weight</th>
                <th>Points</th>
              </tr>
            </thead>
            <tbody>
              {categories.map((cat) => (
                <tr key={cat.name}>
                  <td>{cat.name}</td>
                  <td>
                    <span className={`score-pill score-pill-${scoreClass(cat.score)}`}>
                      {cat.score}/100
                    </span>
                  </td>
                  <td>{cat.weightPercent ?? `${Math.round((cat.weight ?? 0) * 100)}%`}</td>
                  <td className="score-points">+{cat.contributionPoints ?? Math.round(cat.score * (cat.weight ?? 0))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="score-report-card card-elevated">
        <h2 className="score-section-title">Code scan results</h2>
        <p className="score-section-lead">
          We download the published {version ? `v${version} ` : ''}package from npm and scan its source for
          hard-coded credentials, dangerous code execution, suspicious network destinations, install scripts and
          obfuscation. Nothing is executed.
        </p>
        {probe && probe.ran ? (
          <div className="score-check-list">
            <div className="score-check-item pass">
              <span className="score-check-icon" aria-hidden>✓</span>
              <div>
                <strong>Scan completed</strong>
                <p>
                  {probe.filesScanned} file{probe.filesScanned !== 1 ? 's' : ''} scanned
                  {probe.durationMs ? ` in ${(probe.durationMs / 1000).toFixed(1)}s` : ''}
                </p>
              </div>
            </div>
            {Object.entries(CODE_SCAN_CATEGORIES).map(([cat, label]) => {
              const hits = probe.findings.filter((f) => f.category === cat);
              const scored = hits.filter((f) => (f.triage?.status ?? 'confirmed-pattern') === 'confirmed-pattern').length;
              return (
                <div key={cat} className={`score-check-item ${scored ? 'fail' : 'pass'}`}>
                  <span className="score-check-icon" aria-hidden>{scored ? '✗' : '✓'}</span>
                  <div>
                    <strong>{label}</strong>
                    {hits.length ? (
                      <ul className="score-scan-findings">
                        {hits.slice(0, 5).map((f, i) => (
                          <li key={i} id={f.key ? `finding-${f.key}` : undefined}>
                            <span className={SEV_CLASS[f.severity] ?? ''}>{f.severity}</span> {f.title}
                            {f.file ? (() => {
                              const href = ref && version ? fileUrl(ref, version, f.file, f.line) : null;
                              const label = `${f.file}${f.line ? `:${f.line}` : ''}`;
                              return href
                                ? <> <a href={href} rel="noopener noreferrer" target="_blank"><code>{label}</code></a></>
                                : <code> {label}</code>;
                            })() : null}
                            {f.triage ? (
                              <span className={`triage triage-${f.triage.status}`} title={f.triage.reason}>
                                {TRIAGE_LABEL[f.triage.status] ?? f.triage.status}
                              </span>
                            ) : null}
                          </li>
                        ))}
                        {hits.length > 5 ? <li>and {hits.length - 5} more</li> : null}
                      </ul>
                    ) : (
                      <p>None found</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="score-check-list">
            <div className="score-check-item fail">
              <span className="score-check-icon" aria-hidden>○</span>
              <div>
                <strong>Code scan could not run</strong>
                <p>
                  {probe?.reason ?? 'No code scan is recorded for this score.'} The score is reduced because the
                  published code could not be checked.
                </p>
              </div>
            </div>
          </div>
        )}
      </section>

      <section className="score-report-card">
        <h2 className="score-section-title">Category breakdown</h2>
        <div className="score-category-grid">
          {categories.map((cat) => (
            <article key={cat.name} className="score-category-card card-elevated">
              <div className="score-category-head">
                <strong>{cat.name}</strong>
                <span className={`score-pill score-pill-${scoreClass(cat.score)}`}>
                  {cat.score}/100
                </span>
              </div>
              <div className="score-bar-track">
                <div
                  className={`score-bar-fill score-bar-${scoreClass(cat.score)}`}
                  style={{ width: `${cat.score}%` }}
                />
              </div>
              {cat.plainEnglish && (
                <p className="score-category-plain">{cat.plainEnglish}</p>
              )}
              {cat.findings?.length > 0 ? (
                <ul className="score-findings">
                  {cat.findings.map((f) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
              ) : null}
            </article>
          ))}
        </div>
      </section>

      {issues.length > 0 ? (
        <section className="score-report-card">
          <h2 className="score-section-title">Issues found</h2>
          <p className="score-section-lead">
            Plain-language findings from the security scan — fix these to improve your score.
          </p>
          <ul className="score-issues">
            {issues.map((issue, i) => (
              <li key={`${issue.title}-${i}`} className={`score-issue-card card-elevated ${SEV_CLASS[issue.severity] ?? ''}`}>
                <div className="score-issue-head">
                  <span className="score-sev">{issue.severity}</span>
                  <strong>{issue.title}</strong>
                </div>
                <p>{issue.plainEnglish}</p>
                <p className="score-fix">
                  <strong>How to fix:</strong> {issue.fixHint}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {actions.length > 0 ? (
        <section className="score-report-card">
          <h2 className="score-section-title">How to improve your score</h2>
          <ol className="score-actions">
            {actions.map((action, i) => (
              <li key={`${action.category}-${i}`} className="score-action-card card-elevated">
                <div className="score-action-top">
                  <span className="score-action-num">{i + 1}</span>
                  <span className={`score-priority priority-${action.priority}`}>
                    {PRIORITY_LABEL[action.priority] ?? action.priority}
                  </span>
                </div>
                <p className="score-action-text">{action.action}</p>
                <p className="score-action-meta">
                  Est. +{action.expectedScoreIncrease} points · ~{action.effort}
                </p>
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </div>
  );
}