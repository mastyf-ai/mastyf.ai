/**
 * GET /api/v1/cron/welcome-drip — daily: sends the day-2 and day-6 welcome emails that are due (and retries
 * a welcome email that failed at signup). Returns counts only, never addresses.
 * Auth as certified-rescan: `Authorization: Bearer $CRON_SECRET`, or Vercel Cron's user agent when CRON_SECRET is unset.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { runWelcomeDrip } from '@/lib/welcome/drip';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  const bearer = req.headers.get('authorization') === `Bearer ${secret}`;
  const fromVercelCron = /^vercel-cron\//i.test(req.headers.get('user-agent') ?? '');
  if (secret ? !bearer : !fromVercelCron) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  return NextResponse.json(await runWelcomeDrip(240_000));
}
