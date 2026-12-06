/**
 * Shadow verdicts for the open-source proxy and Shield.
 *   POST   /api/v1/shadow  switch on (judges uploaded, already-allowed calls; never blocks)
 *   DELETE /api/v1/shadow  switch off and delete the verdicts
 *   GET    /api/v1/shadow  judge what is pending (bounded), then summarise
 *
 * Like /api/v1/events, a machine's key never reads records back: the summary it gets carries counts
 * and which tool on which server, not the argument snippets. Those are on the signed-in dashboard.
 */
import { NextResponse } from 'next/server';
import { ownerForRequest, type OwnerLookup } from '@/lib/activity/owner';
import { disableShadow, enableShadow, judgePending, shadowSummary } from '@/lib/growth/shadow';
import { recordFunnel } from '@/lib/growth/funnel';
import { foresightShadowSummary, judgeForesightPending } from '@/lib/growth/foresight-shadow';
import { PRODUCTION_SITE_URL } from '@/lib/product-links';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const NO_STORE = { 'Cache-Control': 'no-store' };

type Found = Extract<OwnerLookup, { ok: true }>;

function refuse(found: OwnerLookup): NextResponse | null {
  if (!found.ok) return NextResponse.json({ error: found.error }, { status: found.status, headers: NO_STORE });
  if (found.role === 'workspace' && !found.scopes?.includes('activity:write')) {
    return NextResponse.json(
      { error: 'This key cannot send activity. Create a new key under Settings.' },
      { status: 403, headers: NO_STORE },
    );
  }
  return null;
}

export async function POST(request: Request) {
  const found = await ownerForRequest(request);
  const denied = refuse(found);
  if (denied) return denied;
  const { owner } = found as Found;
  try {
    await enableShadow(owner.ownerId);
    return NextResponse.json({ enabled: true }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: 'Could not switch shadow verdicts on. Try again.' }, { status: 503, headers: NO_STORE });
  }
}

export async function DELETE(request: Request) {
  const found = await ownerForRequest(request);
  const denied = refuse(found);
  if (denied) return denied;
  const { owner } = found as Found;
  try {
    await disableShadow(owner.ownerId);
    return NextResponse.json({ enabled: false }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: 'Could not switch shadow verdicts off. Try again.' }, { status: 503, headers: NO_STORE });
  }
}

export async function GET(request: Request) {
  const found = await ownerForRequest(request);
  const denied = refuse(found);
  if (denied) return denied;
  const { owner, role } = found as Found;
  try {
    const run = await judgePending(owner, { budgetMs: 15_000, max: 60 });
    const foresightRun = await judgeForesightPending(owner).catch(() => null);
    const summary = await shadowSummary(owner);
    const foresight = summary.enabled ? await foresightShadowSummary(owner).catch(() => null) : null;
    if (owner.tier === 'paid') await recordFunnel({ subject: `owner:${owner.ownerId}`, stage: 'paid', ownerId: owner.ownerId });
    const keyOnly = role === 'workspace';
    return NextResponse.json(
      {
        ...summary,
        // A machine key sees which tool and when, not what was sent.
        wouldBlock: summary.wouldBlock.map((c) => (keyOnly ? { ...c, snippet: null } : c)),
        lastRun: run,
        // Foresight-L on free workspaces: judged on the redacted summaries, never blocking.
        foresight: foresight
          ? { ...foresight, catches: foresight.catches.map((c) => (keyOnly ? { ...c, snippet: null } : c)), lastRun: foresightRun }
          : null,
        detailsUrl: `${PRODUCTION_SITE_URL}/dashboard/activity#shadow`,
      },
      { headers: NO_STORE },
    );
  } catch {
    console.error('[shadow] summary failed');
    return NextResponse.json({ error: 'Could not read shadow verdicts. Try again.' }, { status: 503, headers: NO_STORE });
  }
}
