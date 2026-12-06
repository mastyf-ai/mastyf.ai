import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { requireDashboard } from '@/lib/dashboard-data';
import { workspaceTier } from '@/lib/billing/workspace-tier';
import { userCanManageOrg } from '@/lib/org-rbac';
import { formatCount } from '@/lib/format';
import { foresightAccount, foresightApiUrl, foresightConfigured, foresightPlanFor, foresightUsage, PLAN_QUOTA, SHADOW_ONLY_PLANS } from '@/lib/foresight/accounts';
import { ForesightKey } from '@/components/dashboard/ForesightKey';

export const dynamic = 'force-dynamic';

const PLAN_LABEL: Record<string, string> = { starter: 'Developer Pro (shadow)', developer: 'Developer', team: 'Team', business: 'Business', enterprise: 'Enterprise', trial: 'Trial' };

/** Foresight-L for this workspace: plan, usage, key, and how to switch it on. */
export default async function ForesightPage() {
  const { ctx } = await requireDashboard();
  const orgId = ctx.org.id;
  const tier = await workspaceTier(orgId).catch(() => 'free');
  const plan = foresightPlanFor(tier);
  const [account, usage] = await Promise.all([foresightAccount(orgId).catch(() => null), foresightUsage(orgId).catch(() => null)]);
  const canManage = userCanManageOrg(ctx.membership);
  const quota = plan ? PLAN_QUOTA[plan] : null;

  return (
    <>
      <header className="dhead">
        <div>
          <h1>Foresight-L</h1>
          <p>
            Judges each action an agent is about to take by its likely consequences, after your own rules have allowed it,
            and stops the harmful ones before they run.
          </p>
        </div>
      </header>

      <div className="dstack">
        {!plan ? (
          <section className="panel">
            <div className="empty">
              <strong>Included in the paid plans</strong>
              Developer Pro includes 5,000 decisions a month in shadow mode: Foresight-L shows what it would have
              stopped, without blocking. Team includes 1,000,000 decisions a month and blocks harmful actions before
              they run. Your key appears here as soon as the workspace is on a paid plan.
              <p className="shadow-cta">
                <Link href="/pricing" className="btn btn-primary">
                  See the plans
                  <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
                </Link>
                <Link href="/pilot?interest=foresight#contact" className="btn">
                  Run a pilot on your agents first
                </Link>
              </p>
            </div>
          </section>
        ) : !foresightConfigured() ? (
          <p className="notice notice--warn">Foresight-L keys are not available from this deployment yet. Contact support.</p>
        ) : (
          <>
            <section className="panel" aria-labelledby="fs-plan">
              <div className="panel__head">
                <h2 id="fs-plan" className="panel__title">
                  {PLAN_LABEL[plan]} plan
                </h2>
                <span className="panel__meta">{account?.status === 'suspended' ? 'Suspended' : 'Active'}</span>
              </div>
              <div className="metrics">
                <div className="metric">
                  <span className="metric__label">Decisions this month</span>
                  <span className="metric__value">{usage ? formatCount(usage.used) : '—'}</span>
                </div>
                <div className="metric">
                  <span className="metric__label">Included each month</span>
                  <span className="metric__value">{quota && quota < 1e12 ? formatCount(quota) : 'Unlimited'}</span>
                </div>
                <div className="metric">
                  <span className="metric__label">Blocked (30 days)</span>
                  <span className="metric__value">{usage?.last_30_days ? formatCount(usage.last_30_days.block ?? 0) : '—'}</span>
                </div>
              </div>
            </section>

            {SHADOW_ONLY_PLANS.has(plan) ? (
              <p className="notice">
                Developer Pro runs Foresight-L in shadow mode: every verdict is logged and shown, nothing is blocked.{' '}
                <Link href="/pricing">Team</Link> turns on blocking and raises the allowance to 1,000,000 decisions a month.
              </p>
            ) : null}

            <section className="panel" aria-labelledby="fs-key">
              <div className="panel__head">
                <h2 id="fs-key" className="panel__title">
                  API key
                </h2>
                <span className="panel__meta">{foresightApiUrl()}</span>
              </div>
              <ForesightKey prefix={account?.keyPrefix ?? null} canManage={canManage} />
            </section>

            <section className="panel" aria-labelledby="fs-use">
              <div className="panel__head">
                <h2 id="fs-use" className="panel__title">
                  Switch it on
                </h2>
              </div>
              <ul className="fs-steps">
                <li>
                  <b>Mastyf Shield:</b> open Shield → Foresight-L and choose <i>Use my plan&apos;s key</i>. Start in shadow mode
                  (it logs verdicts and never blocks){SHADOW_ONLY_PLANS.has(plan) ? '; on Team you can then switch to enforce.' : ', then switch to enforce.'}
                </li>
                <li>
                  <b>Open-source CLI:</b> <code>mastyf-ai foresight connect</code> on a machine linked with <code>mastyf-ai login</code>,
                  then restart your agents.
                </li>
                <li>
                  <b>Your own code:</b> <code>POST {foresightApiUrl()}/v1/judge</code> with <code>Authorization: Bearer &lt;key&gt;</code>{' '}
                  before each tool call. Every decision returns a signed receipt you can verify offline.
                </li>
              </ul>
            </section>
          </>
        )}
      </div>
    </>
  );
}
