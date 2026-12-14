/**
 * GET /api/v1/foresight/key — the Foresight-L API key for the caller's workspace, so the Shield app
 * (license key) and the open-source CLI (workspace key) can switch Foresight-L on without copying
 * keys around. Paid plans only; the first call creates the workspace's tenant on the API.
 */
import { NextResponse } from 'next/server';
import { ownerForRequest } from '@/lib/activity/owner';
import { ensureForesight, foresightApiUrl, foresightEntitlement, PLAN_QUOTA, revealForesightKey, SHADOW_ONLY_PLANS } from '@/lib/foresight/accounts';
import { workspaceTier } from '@/lib/billing/workspace-tier';

export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET(request: Request) {
  const found = await ownerForRequest(request);
  if (!found.ok) return NextResponse.json({ error: found.error }, { status: found.status, headers: NO_STORE });
  if (found.role === 'member') {
    return NextResponse.json({ error: 'Ask your workspace lead: Foresight-L keys belong to the workspace.' }, { status: 403, headers: NO_STORE });
  }
  const { owner } = found;
  // A site key names a workspace; its plan comes from the workspace's license, a license key's from the purchase.
  // A Shield buyer with no site workspace bought the Developer Pro app plan.
  const tier =
    found.role === 'workspace' || found.role === 'lead'
      ? await workspaceTier(owner.ownerId).catch(() => 'free')
      : owner.tier === 'paid' ? 'pro' : 'free';
  try {
    // A workspace's plan also counts any standalone Foresight-L API plan it bought.
    const ent = await foresightEntitlement(owner.ownerId);   // plan + paid-through date; a lapsed plan is suspended
    const r = await ensureForesight({ ownerId: owner.ownerId, tier, name: owner.ownerId, plan: ent.plan, paidUntil: ent.paidUntil });
    if (!r.ok) {
      const msg =
        r.reason === 'not-paid'
          ? 'Foresight-L comes with Developer Pro, Team, Enterprise and the Foresight-L API plans. See https://www.mastyf.ai/foresight#api'
          : r.reason === 'not-configured'
            ? 'Foresight-L keys are not available from this deployment yet.'
            : 'Foresight-L could not be reached. Try again in a minute.';
      return NextResponse.json({ error: msg }, { status: r.reason === 'not-paid' ? 402 : 503, headers: NO_STORE });
    }
    const key = await revealForesightKey(owner.ownerId);
    if (!key) return NextResponse.json({ error: 'No key on file. Create one in the dashboard.' }, { status: 409, headers: NO_STORE });
    return NextResponse.json(
      {
        key,
        url: foresightApiUrl(),
        plan: r.account.plan,
        monthlyDecisions: PLAN_QUOTA[r.account.plan as keyof typeof PLAN_QUOTA] ?? null,
        // Developer Pro: verdicts only; blocking (enforce mode) needs Team.
        shadowOnly: SHADOW_ONLY_PLANS.has(r.account.plan),
      },
      { headers: NO_STORE },
    );
  } catch {
    console.error('[foresight/key] failed');
    return NextResponse.json({ error: 'Could not read the Foresight-L key. Try again.' }, { status: 503, headers: NO_STORE });
  }
}
