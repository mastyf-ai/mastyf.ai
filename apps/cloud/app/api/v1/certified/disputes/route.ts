/**
 * POST /api/v1/certified/disputes — dispute a code-scan finding (signed-in users).
 * Disputes are public. A dispute is marked "maintainer verified" when the signer's verified email
 * is one the registry lists for the package's maintainers. Only an upheld dispute changes the score.
 */
import { NextRequest, NextResponse } from 'next/server';
import { sql } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { safeAuth } from '@/lib/safe-auth';
import { createDispute } from '@/lib/certified-store';
import { parsePackageId } from '@/lib/package-ref';
import { checkCertifiedWriteRateLimit } from '@/lib/rate-limit';
import { enrichFromNpm } from '@/lib/enrichers/npm-enricher';
import { enrichFromPypi } from '@/lib/enrichers/pypi-enricher';

async function maintainerEmails(ecosystem: string, name: string): Promise<string[]> {
  try {
    if (ecosystem === 'npm') return (await enrichFromNpm(name)).contactEmails ?? [];
    if (ecosystem === 'pypi') return (await enrichFromPypi(name)).meta.contactEmails ?? [];
  } catch {
    /* registry unreachable: the dispute is recorded unverified */
  }
  return [];
}

export async function POST(req: NextRequest) {
  const session = await safeAuth();
  const email = session?.user?.email?.toLowerCase();
  if (!session?.user?.id || !email) return NextResponse.json({ error: 'sign_in_required' }, { status: 401 });
  const limited = await checkCertifiedWriteRateLimit(req, 'dispute');
  if (!limited.success) return NextResponse.json({ error: 'rate_limited' }, { status: 429 });

  const body = (await req.json().catch(() => ({}))) as { package?: string; version?: string; findingKey?: string; reason?: string };
  const ref = parsePackageId(String(body.package ?? ''));
  const version = String(body.version ?? '');
  const findingKey = String(body.findingKey ?? '');
  const reason = String(body.reason ?? '').trim();
  if (!ref || !version || !findingKey || reason.length < 20 || reason.length > 2000) {
    return NextResponse.json({ error: 'invalid_input', message: 'Give the finding and a reason of 20–2,000 characters.' }, { status: 400 });
  }

  // The finding must exist in the stored score of that release.
  let title: string | null = null;
  try {
    const rows = (await getDb().execute(sql`
      SELECT checks FROM package_score_cache WHERE package_name = ${ref.id} AND version = ${version}
      ORDER BY computed_at DESC LIMIT 1
    `)) as unknown as Array<{ checks: Array<Record<string, unknown>> }>;
    const probe = rows[0]?.checks?.find((c) => c.id === 'behavioral-probe');
    const f = ((probe?.findings as Array<Record<string, unknown>> | undefined) ?? []).find((x) => x.key === findingKey);
    if (f) title = `${String(f.title)} (${String(f.file)}${f.line ? `:${f.line}` : ''})`;
  } catch {
    return NextResponse.json({ error: 'unavailable' }, { status: 503 });
  }
  if (!title) return NextResponse.json({ error: 'finding_not_found' }, { status: 404 });

  const maintainerVerified = (await maintainerEmails(ref.ecosystem, ref.name)).includes(email);
  const created = await createDispute({
    pkg: ref.id, version, findingKey, findingTitle: title, reason,
    userId: session.user.id, email, maintainerVerified,
  });
  if (!created) return NextResponse.json({ error: 'unavailable' }, { status: 503 });
  return NextResponse.json({ ok: true, id: created.id, maintainerVerified });
}
