/** GET /api/v1/certified/policy?package=<id> — Shield policy generated from the live probe (YAML). */
import { NextRequest, NextResponse } from 'next/server';
import { resolvePackageScore } from '@/lib/package-score-resolver';
import { parsePackageId } from '@/lib/package-ref';
import { shieldPolicyFromManifest } from '@/lib/policy-from-manifest';

export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const ref = parsePackageId(req.nextUrl.searchParams.get('package') ?? '');
  if (!ref) return NextResponse.json({ error: 'invalid_package' }, { status: 400 });
  try {
    const score = await resolvePackageScore(ref.id);
    const live = (score.checks as Array<Record<string, unknown>>).find((c) => c.id === 'live-probe') ?? null;
    const yaml = shieldPolicyFromManifest(ref, score.version, score.score, live as never);
    if (!yaml) return NextResponse.json({ error: 'no_live_probe', message: 'The live sandbox probe has not listed this release\'s tools yet.' }, { status: 404 });
    const file = `mastyf-shield-${ref.name.replace(/[^a-z0-9]+/gi, '-')}.yaml`;
    return new NextResponse(yaml, {
      headers: { 'Content-Type': 'text/yaml; charset=utf-8', 'Content-Disposition': `inline; filename="${file}"` },
    });
  } catch {
    return NextResponse.json({ error: 'unavailable' }, { status: 503 });
  }
}
