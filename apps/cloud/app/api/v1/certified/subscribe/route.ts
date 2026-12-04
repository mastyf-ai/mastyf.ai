/** POST /api/v1/certified/subscribe {package, email} — double opt-in alert when a release gets worse. */
import { NextRequest, NextResponse } from 'next/server';
import { subscribe, validEmail } from '@/lib/certified-store';
import { parsePackageId } from '@/lib/package-ref';
import { checkCertifiedWriteRateLimit } from '@/lib/rate-limit';

export async function POST(req: NextRequest) {
  const limited = await checkCertifiedWriteRateLimit(req, 'subscribe');
  if (!limited.success) return NextResponse.json({ error: 'rate_limited' }, { status: 429, headers: { 'Retry-After': String(limited.retryAfter) } });
  const body = (await req.json().catch(() => ({}))) as { package?: string; email?: string };
  const ref = parsePackageId(String(body.package ?? ''));
  const email = String(body.email ?? '').trim();
  if (!ref || !validEmail(email)) return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
  const result = await subscribe(ref.id, email);
  if (result === 'email-unavailable') return NextResponse.json({ error: 'email_unavailable' }, { status: 503 });
  if (result === 'error') return NextResponse.json({ error: 'could_not_send' }, { status: 502 });
  return NextResponse.json({ ok: true });
}
