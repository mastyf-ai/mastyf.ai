import { NextRequest, NextResponse } from 'next/server';
import { confirmSubscription } from '@/lib/certified-store';

export async function GET(req: NextRequest) {
  const pkg = await confirmSubscription(req.nextUrl.searchParams.get('token') ?? '');
  const to = new URL(pkg ? `/certified/${encodeURIComponent(pkg)}?alerts=on` : '/certified?alerts=invalid', req.url);
  return NextResponse.redirect(to, 303);
}
