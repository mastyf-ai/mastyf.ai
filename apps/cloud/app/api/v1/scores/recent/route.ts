import { after, NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { recentScoresQueries } from '@/lib/recent-scores';
import type { PublishableScoreReport } from '@/lib/score-report';
import { computeTrustGrade } from '@/lib/trust-badge-grade';
import { getLatestVersions, isCurrentVersion } from '@/lib/npm-latest';
import { rescoreOutdatedPackages } from '@/lib/package-score-resolver';

type CacheRow = {
  package_name: string;
  version: string;
  scan_tier: string;
  score: number;
  level: string;
  grade: string;
  score_report: PublishableScoreReport;
  checks: unknown[];
  computed_at: string;
  expires_at: string;
};

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const offset = Math.max(0, parseInt(searchParams.get('offset') || '0', 10));
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || '50', 10)));
    const search = searchParams.get('q')?.trim() || '';
    const eco = searchParams.get('ecosystem');
    const sort = searchParams.get('sort');
    const on = (k: string) => searchParams.get(k) === '1';

    const db = getDb();

    // Every package ever scored, once each at its newest score; the card shows how old it is.
    const { list, count } = recentScoresQueries({
      limit,
      offset,
      search: search || undefined,
      ecosystem: eco === 'npm' || eco === 'pypi' || eco === 'docker' ? eco : undefined,
      noKnownCves: on('nocves'),
      provenance: on('provenance'),
      liveProbed: on('live'),
      sort: sort === 'score' || sort === 'downloads' ? sort : 'recent',
    });
    const rows = (await db.execute(list)) as unknown as CacheRow[];
    const totalRow = ((await db.execute(count)) as unknown as { cnt: string }[])[0];
    const total = parseInt(totalRow?.cnt || '0', 10);

    // A score is only shown for the release npm serves today. Packages whose newest score is
    // for an older release are listed without that score and re-scored in the background.
    const latest = await getLatestVersions(rows.map((r) => r.package_name));
    const outdated = rows
      .filter((r) => !isCurrentVersion(r.version, latest.get(r.package_name) ?? null))
      .map((r) => r.package_name);
    if (outdated.length) after(() => rescoreOutdatedPackages(outdated));

    return NextResponse.json({
      packages: rows.map((r) => {
        const current = latest.get(r.package_name) ?? null;
        if (!isCurrentVersion(r.version, current)) {
          return {
            id: `${r.package_name}@${current}`,
            packageName: r.package_name,
            version: current,
            outdated: true,
            scoredVersion: r.version,
          };
        }
        return {
          id: `${r.package_name}@${r.version}`,
          packageName: r.package_name,
          version: r.version,
          scanTier: r.scan_tier,
          score: r.score,
          grade: r.grade || computeTrustGrade(r.score),
          level: r.level,
          scoreReport: r.score_report,
          checks: r.checks,
          computedAt: r.computed_at,
          expiresAt: r.expires_at,
        };
      }),
      total,
      offset,
      limit,
      hasMore: offset + rows.length < total,
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : 'Internal error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}