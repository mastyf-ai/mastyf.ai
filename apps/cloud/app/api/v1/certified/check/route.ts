/**
 * Trust check for Mastyf Shield's trust gate and for agents deciding whether to install an MCP server.
 * GET /api/v1/certified/check?package=<id>[&version=<pinned>]
 * Returns the score of npm's/PyPI's/Docker Hub's latest release plus any critical live-probe findings.
 */
import { NextRequest, NextResponse } from 'next/server';
import {
  InvalidPackageNameError,
  PackageNotFoundError,
  resolvePackageScore,
} from '@/lib/package-score-resolver';
import { getLatestVersion } from '@/lib/npm-latest';
import { parsePackageId } from '@/lib/package-ref';

export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get('package')?.trim() ?? '';
  const pinned = req.nextUrl.searchParams.get('version')?.trim() || null;
  const ref = parsePackageId(id);
  if (!ref) return NextResponse.json({ error: 'invalid_package' }, { status: 400 });
  try {
    const score = await resolvePackageScore(ref.id);
    const live = (score.checks as Array<Record<string, unknown>>).find((c) => c.id === 'live-probe');
    const findings = ((live?.behaviour as { findings?: Array<{ severity: string; title: string }> } | null)?.findings ?? [])
      .filter((f) => f.severity === 'critical')
      .map((f) => f.title);
    return NextResponse.json(
      {
        package: ref.id,
        score: score.score,
        grade: score.grade,
        scoredVersion: score.version,
        latestVersion: await getLatestVersion(ref.id),
        pinnedVersion: pinned,
        pinnedIsScored: pinned ? pinned === score.version : null,
        liveProbe: live ? String(live.status) : 'not-run',
        criticalLiveFindings: findings,
        computedAt: score.computedAt,
        url: `/certified/${encodeURIComponent(ref.id)}`,
      },
      { headers: { 'Cache-Control': 'public, max-age=300' } },
    );
  } catch (err) {
    if (err instanceof PackageNotFoundError || err instanceof InvalidPackageNameError) {
      return NextResponse.json({ error: 'not_found' }, { status: 404 });
    }
    return NextResponse.json({ error: 'unavailable' }, { status: 503 });
  }
}
