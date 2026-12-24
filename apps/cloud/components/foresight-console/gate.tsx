import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { requireDashboard } from '@/lib/dashboard-data';
import { userCanManageOrg } from '@/lib/org-rbac';
import { foresightAccount, foresightConfigured, foresightPlanForOrg, PLAN_QUOTA } from '@/lib/foresight/accounts';

/** The workspace's Foresight-L standing for a console page: either ready (with role and quota) or a panel to show instead. */
export async function consoleGate() {
  const { ctx } = await requireDashboard();
  // Every workspace has a plan: its paid one, or the free tier.
  const plan = await foresightPlanForOrg(ctx.org.id).catch(() => null);
  const canManage = userCanManageOrg(ctx.membership);
  if (!plan) return { ready: false as const, panel: <Upsell /> };
  if (!foresightConfigured()) return { ready: false as const, panel: <p className="notice notice--warn">Foresight-L keys are not available from this deployment yet. Contact support.</p> };
  const account = await foresightAccount(ctx.org.id).catch(() => null);
  if (!account?.hasKey || account.status !== 'active') {
    return {
      ready: false as const,
      panel: (
        <p className="notice">
          {account?.status === 'suspended' ? 'Foresight-L is suspended for this workspace.' : 'This workspace has no Foresight-L key yet.'}{' '}
          <Link href="/dashboard/foresight/setup">Set it up</Link> to see live decisions here.
        </p>
      ),
    };
  }
  return { ready: true as const, canManage, plan, quota: PLAN_QUOTA[plan], orgId: ctx.org.id };
}

function Upsell() {
  return (
    <section className="panel">
      <div className="empty">
        <strong>Included in the paid plans</strong>
        Developer Pro includes 5,000 Foresight-L 1.7B decisions a month, Team 250,000 and the standalone API plans up to 2,000,000, starting in shadow mode with enforcement one switch away, with this console: a live feed of
        every decision and why, session timelines, a shadow-mode report, signed receipts you can verify, your own rules and a playground.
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
  );
}
