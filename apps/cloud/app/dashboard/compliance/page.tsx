import Link from 'next/link';
import { ArrowRight, Download } from 'lucide-react';
import { requireDashboard } from '@/lib/dashboard-data';
import { complianceAccess } from '@/lib/compliance/access';
import { workspaceEvidence } from '@/lib/compliance/workspace-evidence';
import { assess, FRAMEWORKS } from '@/lib/compliance/frameworks';
import { STATUS_LABEL } from '@/lib/compliance/pack';
import { formatCount } from '@/lib/format';

export const dynamic = 'force-dynamic';

/** The workspace compliance evidence pack: every connected machine, mapped provision by provision. */
export default async function CompliancePage() {
  const { ctx } = await requireDashboard();
  const access = await complianceAccess(ctx.org.id);

  const intro = (
    <header className="dhead">
      <div>
        <h1>Compliance</h1>
        <p>
          The EU AI Act, India&apos;s DPDP Act and Rules, RBI FREE-AI, the CERT-In Directions and SOC 2, provision by provision,
          against what Mastyf records for every machine in this workspace. An evidence map for your auditor, not legal advice.
        </p>
      </div>
      {access.allowed ? (
        <div className="dhead__actions">
          <a href="/api/v1/compliance/pack?format=html" className="btn btn-primary">
            <Download size={14} strokeWidth={2} aria-hidden="true" />
            Download pack
          </a>
          <a href="/api/v1/compliance/pack?format=json" className="btn">
            Evidence (JSON)
          </a>
        </div>
      ) : null}
    </header>
  );

  if (!access.allowed) {
    return (
      <>
        {intro}
        <div className="dstack">
          <section className="panel">
            <div className="empty">
              <strong>Part of Team and Enterprise</strong>
              One pack for every machine in the workspace, built from the decisions they already send to mastyf.ai, with the
              signed Foresight-L receipts verified. On any plan, <code>mastyf-ai compliance --open</code> builds the same pack
              for a single machine, including its clock and signed receipts.
              <p className="shadow-cta">
                <Link href="/pricing" className="btn btn-primary">
                  See Team
                  <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
                </Link>
                <Link href="/docs/compliance" className="btn">
                  What the pack covers
                </Link>
              </p>
            </div>
          </section>
        </div>
      </>
    );
  }

  const evidence = await workspaceEvidence({
    ownerId: ctx.org.id,
    name: ctx.org.name,
    tier: access.paid ? 'paid' : 'free',
    policyYaml: ctx.policy?.yamlContent ?? null,
  }).catch(() => null);
  const results = evidence ? assess(evidence, FRAMEWORKS) : null;

  return (
    <>
      {intro}
      <div className="dstack">
        {!evidence || !results ? (
          <p className="notice notice--warn">The evidence could not be read just now. Reload in a minute.</p>
        ) : (
          <>
            <section className="panel" aria-labelledby="c-scope">
              <div className="panel__head">
                <h2 id="c-scope" className="panel__title">
                  Evidence
                </h2>
                <span className="panel__meta">{evidence.scope.machines} machines</span>
              </div>
              <div className="metrics">
                <div className="metric">
                  <span className="metric__label">Decisions logged</span>
                  <span className="metric__value">{formatCount(evidence.log.total)}</span>
                </div>
                <div className="metric">
                  <span className="metric__label">Blocked</span>
                  <span className="metric__value">{formatCount(evidence.log.blocked)}</span>
                </div>
                <div className="metric">
                  <span className="metric__label">Kept for</span>
                  <span className="metric__value">{evidence.retentionDays} days</span>
                </div>
                <div className="metric">
                  <span className="metric__label">Signed receipts verified</span>
                  <span className="metric__value">
                    {evidence.receipts.signed.present ? (evidence.receipts.signed.valid ? formatCount(evidence.receipts.signed.receipts) : 'Failed') : '—'}
                  </span>
                </div>
              </div>
              <p className="dim">Stored in {evidence.location.storedAt}: {evidence.location.basis}.</p>
            </section>

            {results.map((r) => (
              <section className="panel" key={r.framework.id} aria-labelledby={`c-${r.framework.id}`}>
                <div className="panel__head">
                  <h2 id={`c-${r.framework.id}`} className="panel__title">
                    {r.framework.name}
                  </h2>
                  <span className="panel__meta">
                    {r.counts.evidenced} evidenced · {r.counts.partial} partly · {r.counts.gap} gaps · {r.counts.organisational} your process
                  </span>
                </div>
                <div className="table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th scope="col">Provision</th>
                        <th scope="col">Status</th>
                        <th scope="col" className="col-opt">
                          What the workspace shows
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {r.results.map(({ provision: p, assessment: a }) => (
                        <tr key={p.id}>
                          <td>
                            <b>{p.citation}</b> {p.title}
                          </td>
                          <td>
                            <span className={`verdict verdict--${a.status === 'evidenced' ? 'allow' : a.status === 'gap' ? 'block' : 'flag'}`}>{STATUS_LABEL[a.status]}</span>
                          </td>
                          <td className="col-opt">
                            {a.finding}
                            {a.action ? <span className="cell-sub">→ {a.action}</span> : null}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ))}
            <p className="dim">
              Per-machine checks (clock against NIC/NPL, Shield&apos;s ledger): run <code>mastyf-ai compliance</code> on each machine, or
              use Compliance in the Shield app. <Link href="/docs/compliance">How the pack works</Link>.
            </p>
          </>
        )}
      </div>
    </>
  );
}
