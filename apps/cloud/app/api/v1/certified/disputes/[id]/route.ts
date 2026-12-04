/**
 * PATCH /api/v1/certified/disputes/<id> {status: 'upheld'|'rejected', note} — Mastyf reviewers only
 * (emails in MASTYF_CERTIFIED_REVIEWERS). Upholding re-scores the release without that finding.
 */
import { NextRequest, NextResponse } from 'next/server';
import { safeAuth } from '@/lib/safe-auth';
import { resolveDispute } from '@/lib/certified-store';
import { resolvePackageScore } from '@/lib/package-score-resolver';

export const maxDuration = 60;

function isReviewer(email?: string | null): boolean {
  const list = (process.env.MASTYF_CERTIFIED_REVIEWERS ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  return Boolean(email && list.includes(email.toLowerCase()));
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const session = await safeAuth();
  if (!isReviewer(session?.user?.email)) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const { id } = await ctx.params;
  const body = (await req.json().catch(() => ({}))) as { status?: string; note?: string };
  if (body.status !== 'upheld' && body.status !== 'rejected') return NextResponse.json({ error: 'invalid_status' }, { status: 400 });
  const note = String(body.note ?? '').trim().slice(0, 2000);
  if (note.length < 10) return NextResponse.json({ error: 'note_required' }, { status: 400 });
  const resolved = await resolveDispute(id, body.status, note);
  if (!resolved) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  if (body.status === 'upheld') {
    await resolvePackageScore(resolved.pkg, { forceRefresh: true }).catch(() => null);
  }
  return NextResponse.json({ ok: true });
}
