/**
 * Opt out of the welcome series from the signed link in each email.
 * GET shows a confirm button (link scanners prefetch GETs, so a GET never unsubscribes on its own);
 * POST unsubscribes. Mail apps' one-click unsubscribe (RFC 8058) POSTs here too.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { optOutOfWelcome, verifyUnsubscribeToken } from '@/lib/welcome/drip';

export const dynamic = 'force-dynamic';

const page = (title: string, body: string) =>
  new NextResponse(
    `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · Mastyf</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0a0a0b;color:#ededea;font:16px/1.6 'DM Sans','Segoe UI',Helvetica,Arial,sans-serif}
main{max-width:440px;padding:40px 32px;border:1px solid #26262a;border-radius:20px;background:#111113;text-align:center}
h1{font-size:22px;margin:0 0 10px;color:#f7f7f3}p{color:#a3a39b;margin:0 0 22px}
button{background:#c4ab70;color:#0a0a0b;border:0;border-radius:10px;padding:13px 24px;font:600 15px inherit;cursor:pointer}a{color:#c4ab70}</style></head>
<body><main>${body}</main></body></html>`,
    { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } },
  );

function params(req: NextRequest) {
  const u = req.nextUrl.searchParams.get('u') ?? '';
  const t = req.nextUrl.searchParams.get('t') ?? '';
  return { u, t };
}

export async function GET(req: NextRequest) {
  const { u, t } = params(req);
  if (!(await verifyUnsubscribeToken(u, t))) {
    return page('Link not valid', `<h1>This link isn't valid</h1><p>It may have been cut short. Reply to any welcome email and we'll stop them for you.</p>`);
  }
  const action = `/api/v1/email/unsubscribe?u=${encodeURIComponent(u)}&t=${encodeURIComponent(t)}`;
  return page('Stop welcome emails', `<h1>Stop the welcome emails?</h1><p>You'll stop getting the Mastyf welcome series. Your account and anything about your plan or billing are not affected.</p>
<form method="post" action="${action}"><button type="submit">Stop welcome emails</button></form>`);
}

export async function POST(req: NextRequest) {
  const { u, t } = params(req);
  if (!(await verifyUnsubscribeToken(u, t))) {
    return page('Link not valid', `<h1>This link isn't valid</h1><p>Reply to any welcome email and we'll stop them for you.</p>`);
  }
  const ok = await optOutOfWelcome(u).catch(() => false);
  if (!ok) return page('Try again', `<h1>Something went wrong</h1><p>We couldn't save that just now. Try again in a minute.</p>`);
  return page('Done', `<h1>Done. No more welcome emails.</h1><p>Your account is unchanged. <a href="https://www.mastyf.ai/dashboard">Open your dashboard</a></p>`);
}
