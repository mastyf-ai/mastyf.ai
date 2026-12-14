/**
 * GET /api/v1/cron/foresight-sync — daily safety sweep: every Foresight-L tenant gets its owner's current plan and
 * paid-through date (or is suspended), so nobody keeps using Foresight-L after their plan lapses.
 * Auth as certified-rescan: `Authorization: Bearer $CRON_SECRET`, or Vercel Cron's user agent when CRON_SECRET is unset.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { sweepForesightAccounts } from '@/lib/foresight/accounts';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  const bearer = req.headers.get('authorization') === `Bearer ${secret}`;
  const fromVercelCron = /^vercel-cron\//i.test(req.headers.get('user-agent') ?? '');
  if (secret ? !bearer : !fromVercelCron) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  return NextResponse.json(await sweepForesightAccounts(240_000));
}
