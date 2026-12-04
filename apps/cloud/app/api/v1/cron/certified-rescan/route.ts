/**
 * Certified nightly job (see lib/certified-nightly.ts): discover servers, record each registry's
 * latest version, and score new releases and newly discovered servers.
 *
 * Triggered by Vercel Cron (vercel.json). Accepted when either
 *   - the request carries `Authorization: Bearer $CRON_SECRET` (Vercel sends this when CRON_SECRET is set), or
 *   - CRON_SECRET is not set and the request comes from Vercel Cron (user agent "vercel-cron/…").
 * In both cases a database lock allows one run per 20 hours, so a repeated or spoofed call cannot
 * multiply the work. With the secret, `?force=1` runs again immediately (manual catch-up).
 */
import { NextRequest, NextResponse } from 'next/server';
import { runNightly } from '@/lib/certified-nightly';

export const maxDuration = 300;

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  const bearer = req.headers.get('authorization') === `Bearer ${secret}`;
  const fromVercelCron = /^vercel-cron\//i.test(req.headers.get('user-agent') ?? '');
  if (secret ? !bearer : !fromVercelCron) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const force = Boolean(secret && bearer && req.nextUrl.searchParams.get('force') === '1');
  const report = await runNightly({ budgetMs: 270_000, force });
  return NextResponse.json(report, { status: report.ran ? 200 : 202 });
}
