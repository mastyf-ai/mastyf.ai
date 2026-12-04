/**
 * Nightly: look for new releases of every scored MCP server and score them, so the Certified list
 * never shows a superseded release. Each new release is diffed against the previous one (alerts go
 * to subscribers when it got worse) and queued for a live sandbox probe by the scan worker.
 *
 * Vercel Cron calls this with `Authorization: Bearer $CRON_SECRET`.
 */
import { NextRequest, NextResponse } from 'next/server';
import { getLatestVersions } from '@/lib/npm-latest';
import { markChecked, packagesToCheck } from '@/lib/certified-store';
import { resolvePackageScore } from '@/lib/package-score-resolver';

export const maxDuration = 300;
const TIME_BUDGET_MS = 240_000;

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const started = Date.now();
  const batch = await packagesToCheck(400);
  const latest = await getLatestVersions(batch.map((b) => b.pkg));
  const changed = batch.filter((b) => {
    const v = latest.get(b.pkg);
    return v && v !== b.latest;
  });

  let rescored = 0;
  const failed: string[] = [];
  for (const b of changed) {
    if (Date.now() - started > TIME_BUDGET_MS) break;
    try {
      await resolvePackageScore(b.pkg);
      rescored++;
    } catch {
      failed.push(b.pkg);
    }
    await markChecked(b.pkg);
  }
  // Unchanged packages were checked too.
  for (const b of batch) if (!changed.includes(b) && latest.get(b.pkg)) await markChecked(b.pkg);

  return NextResponse.json({
    checked: batch.length,
    newReleases: changed.length,
    rescored,
    failed,
    deferred: changed.length - rescored - failed.length,
    ms: Date.now() - started,
  });
}
