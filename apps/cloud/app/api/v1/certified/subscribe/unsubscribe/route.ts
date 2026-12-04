import { NextRequest, NextResponse } from 'next/server';
import { unsubscribe } from '@/lib/certified-store';

export async function GET(req: NextRequest) {
  const pkg = await unsubscribe(req.nextUrl.searchParams.get('token') ?? '');
  const to = new URL(pkg ? `/certified/${encodeURIComponent(pkg)}?alerts=off` : '/certified', req.url);
  return NextResponse.redirect(to, 303);
}
