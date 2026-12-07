import { NextResponse } from 'next/server';
import { OPS, consoleCall } from '@/lib/foresight/console/server';

export const dynamic = 'force-dynamic';

async function handle(request: Request, params: Promise<{ op: string }>) {
  const { op } = await params;
  const spec = OPS[op];
  if (!spec) return NextResponse.json({ error: 'unknown operation' }, { status: 404 });
  if (spec.method !== request.method) return NextResponse.json({ error: 'method not allowed' }, { status: 405 });
  let body: unknown = undefined;
  if (request.method !== 'GET') {
    try {
      body = await request.json();
    } catch {
      body = undefined;
    }
  }
  const r = await consoleCall(op, new URL(request.url).searchParams, body);
  return NextResponse.json(r.body, { status: r.status, headers: { 'cache-control': 'no-store' } });
}

type Ctx = { params: Promise<{ op: string }> };
export const GET = (request: Request, { params }: Ctx) => handle(request, params);
export const POST = (request: Request, { params }: Ctx) => handle(request, params);
export const PUT = (request: Request, { params }: Ctx) => handle(request, params);
