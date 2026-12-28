import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { requireDashboard } from '@/lib/dashboard-data';
import { workspaceTier } from '@/lib/billing/workspace-tier';
import { userCanManageOrg } from '@/lib/org-rbac';
import { formatCount } from '@/lib/format';
import { foresightAccount, foresightApiUrl, foresightConfigured, foresightUsage, FREE_LIMITS, PLAN_QUOTA, foresightPlanForOrg } from '@/lib/foresight/accounts';
import { ForesightKey } from '@/components/dashboard/ForesightKey';

export const dynamic = 'force-dynamic';

const PLAN_LABEL: Record<string, string> = { free: 'Free', starter: 'Developer Pro', developer: 'Developer', team: 'Team', business: 'Business', enterprise: 'Enterprise', trial: 'Trial', api_starter: 'API Starter', api_growth: 'API Growth', api_scale: 'API Scale' };

/** Foresight-L setup for this workspace: plan, usage, key, and how to switch it on. */
export default async function ForesightSetupPage() {
  const { ctx } = await requireDashboard();
  const orgId = ctx.org.id;
  const plan = await foresightPlanForOrg(orgId);
  const [account, usage] = await Promise.all([foresightAccount(orgId).catch(() => null), foresightUsage(orgId).catch(() => null)]);
  const canManage = userCanManageOrg(ctx.membership);
  const quota = plan ? PLAN_QUOTA[plan] : null;

  return (
    <>

      <div className="dstack">
        {!plan ? (
          <section className="panel">
            <div className="empty">
              <strong>Included in the paid plans</strong>
              Developer Pro includes 5,000 Foresight-L 1.7B decisions a month, Team 250,000, and the standalone API plans 20,000 to 2,000,000. It starts in
              shadow mode, showing what it would do, and blocks only after a workspace admin switches enforcement on. Your key appears here as soon as the workspace is on a paid plan, and the Shield app picks it up
              by itself.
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
                {plan === 'free' ? (
                  <div className="metric">
                    <span className="metric__label">Input tokens this month</span>
                    <span className="metric__value">
                      {usage ? formatCount(usage.tokens_used ?? 0) : '—'} / {formatCount(FREE_LIMITS.tokensPerMonth)}
                    </span>
                  </div>
                ) : null}
                <div className="metric">
                  <span className="metric__label">Blocked (30 days)</span>
                  <span className="metric__value">{usage?.last_30_days ? formatCount(usage.last_30_days.block ?? 0) : '—'}</span>
                </div>
              </div>
            </section>

            {plan === 'free' ? (
              <p className="notice">
                Free plan: {formatCount(FREE_LIMITS.decisionsPerMonth)} decisions and {formatCount(FREE_LIMITS.tokensPerMonth)} input
                tokens a month, at most {formatCount(FREE_LIMITS.tokensPerDecision)} tokens per decision, {FREE_LIMITS.batch} actions
                per batch and {FREE_LIMITS.requestsPerSecond} request a second. Same Foresight-L 1.7B model as the paid plans. Limits
                are hard stops: a call over one is refused, never charged, and the allowance resets on the 1st (UTC).{' '}
                <Link href="/foresight#api">The API plans</Link> raise them.
              </p>
            ) : null}

            {usage && quota && quota < 1e12 && usage.used >= quota ? (
              <p className="notice notice--warn">
                This month&apos;s {formatCount(quota)} decisions are used up. Calls continue with Mastyf&apos;s local checks
                only until next month. <Link href="/foresight#api">The API plans</Link> include up to 2,000,000 a month.
              </p>
            ) : usage && quota && quota < 1e12 && usage.used >= quota * 0.8 ? (
              <p className="notice">
                {Math.round((usage.used / quota) * 100)}% of this month&apos;s {formatCount(quota)} decisions used. When they
                run out, calls continue with Mastyf&apos;s local checks only. <Link href="/foresight#api">The API plans</Link> include up to 2,000,000.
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
                <Link href="/foresight#walkthrough" className="panel__meta">
                  Full walkthrough →
                </Link>
              </div>
              <ul className="fs-steps">
                <li>
                  <b>Mastyf Shield:</b> open Shield → Foresight-L and choose <i>Use my plan&apos;s key</i>. Start in shadow mode
                  (it logs verdicts and never blocks). To block, a workspace admin first switches enforcement on under
                  Foresight-L → Shadow report; until then every call stays in shadow mode, whatever Shield asks for.
                </li>
                <li>
                  <b>Codex, Antigravity, Cursor and other agents:</b> run <code>npx @mastyf_ai/connect</code> on the machine
                  where they run and paste your key. It starts in shadow mode and covers their local MCP servers.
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
