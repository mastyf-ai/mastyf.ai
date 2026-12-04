/** GET /api/v1/certified/history?package=<id> — score per release and the latest release diff. */
import { NextRequest, NextResponse } from 'next/server';
import { getHistory, latestReleaseEvent, listDisputes } from '@/lib/certified-store';
import { parsePackageId } from '@/lib/package-ref';

export async function GET(req: NextRequest) {
  const ref = parsePackageId(req.nextUrl.searchParams.get('package') ?? '');
  if (!ref) return NextResponse.json({ error: 'invalid_package' }, { status: 400 });
  const history = await getHistory(ref.id);
  const latest = history[history.length - 1];
  return NextResponse.json({
    package: ref.id,
    history,
    latestChange: latest ? await latestReleaseEvent(ref.id, latest.version) : null,
    disputes: await listDisputes(ref.id),
  });
}
