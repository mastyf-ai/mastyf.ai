/**
 * POST /api/v1/funnel { stage, instanceId } — a machine reports the first time it reached a stage
 * (connected, ran a Certified check, made a report, ...). Only sent when the machine already uploads
 * activity; carries no content. The site adds the stages it sees itself (a teammate, a paid plan).
 */
import { NextResponse } from 'next/server';
import { ownerForRequest } from '@/lib/activity/owner';
import { CLIENT_STAGES, isFunnelStage, recordFunnel } from '@/lib/growth/funnel';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };
const INSTANCE = /^[A-Za-z0-9._:-]{1,80}$/;

export async function POST(request: Request) {
  const found = await ownerForRequest(request);
  if (!found.ok) return NextResponse.json({ error: found.error }, { status: found.status, headers: NO_STORE });

  let body: { stage?: unknown; instanceId?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400, headers: NO_STORE });
  }
  if (!isFunnelStage(body.stage) || !CLIENT_STAGES.includes(body.stage)) {
    return NextResponse.json({ error: 'Unknown stage' }, { status: 400, headers: NO_STORE });
  }
  const instance = typeof body.instanceId === 'string' && INSTANCE.test(body.instanceId) ? body.instanceId : null;
  const ownerId = found.owner.ownerId;

  await recordFunnel({ subject: instance ? `instance:${instance}` : `owner:${ownerId}`, stage: body.stage, ownerId });
  if (found.owner.memberEmail) await recordFunnel({ subject: `owner:${ownerId}`, stage: 'second_user', ownerId });
  if (found.owner.tier === 'paid') await recordFunnel({ subject: `owner:${ownerId}`, stage: 'paid', ownerId });
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}
