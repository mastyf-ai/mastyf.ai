/**
 * POST /api/v1/certified/lookup { packages: [{ id, version? }] } — what Certified knows about up to
 * 50 MCP servers, from the database only. Used by `mastyf-ai check` and the pull request check.
 * Public data, no key needed; servers never seen before are queued for scoring.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { lookupPackages, MAX_LOOKUP, type LookupRequest } from '@/lib/certified-lookup';
import { checkCertifiedLookupRateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const limited = await checkCertifiedLookupRateLimit(request);
  if (!limited.success) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429, headers: { 'Retry-After': String(limited.retryAfter) } });
  }
  let body: { packages?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  if (!Array.isArray(body.packages) || body.packages.length === 0 || body.packages.length > MAX_LOOKUP) {
    return NextResponse.json({ error: `Send 1 to ${MAX_LOOKUP} packages` }, { status: 400 });
  }
  const reqs: LookupRequest[] = body.packages
    .filter((p): p is { id: unknown; version?: unknown } => !!p && typeof p === 'object')
    .map((p) => ({ id: String(p.id ?? ''), version: typeof p.version === 'string' ? p.version : null }));
  try {
    const results = await lookupPackages(reqs);
    return NextResponse.json({ results }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    console.error('[certified/lookup] failed');
    return NextResponse.json({ error: 'unavailable' }, { status: 503 });
  }
}
