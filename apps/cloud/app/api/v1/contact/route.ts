import { createHash } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';
import { z } from 'zod';
import { emailConfigured, sendEmail } from '@/lib/email';
import { PILOT_CONTACT } from '@/lib/product-links';
import { INTERESTS } from '@/lib/contact';

/**
 * Pilot / contact enquiries from /pilot. Validated, rate limited per IP (5 an hour), and delivered by email to the
 * founder with the visitor's address as reply-to. Nothing is stored. A filled honeypot field is accepted silently.
 */


const Body = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(200),
  company: z.string().trim().min(1).max(160),
  role: z.string().trim().max(120).optional().default(''),
  interest: z.enum(INTERESTS),
  agents: z.string().trim().max(160).optional().default(''),
  message: z.string().trim().min(20, 'Tell us a little more (at least 20 characters).').max(5000),
  website: z.string().max(0).optional().default(''), // honeypot: must stay empty
});

let limiter: Ratelimit | null | undefined;
const memory = new Map<string, number[]>();

async function allowed(ip: string): Promise<boolean> {
  const key = createHash('sha256').update(ip).digest('hex').slice(0, 32);
  if (limiter === undefined) {
    const url = process.env.UPSTASH_REDIS_REST_URL, token = process.env.UPSTASH_REDIS_REST_TOKEN;
    limiter = url && token ? new Ratelimit({ redis: new Redis({ url, token }), limiter: Ratelimit.slidingWindow(5, '1 h'), prefix: 'mastyf-ai:cloud:contact' }) : null;
  }
  if (limiter) return (await limiter.limit(key)).success;
  const now = Date.now(), recent = (memory.get(key) || []).filter((t) => now - t < 3_600_000);
  recent.push(now); memory.set(key, recent);
  return recent.length <= 5;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export async function POST(req: NextRequest) {
  let json: unknown;
  try { json = await req.json(); } catch { return NextResponse.json({ error: 'Invalid request.' }, { status: 400 }); }
  const parsed = Body.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    if (issue?.path[0] === 'website') return NextResponse.json({ ok: true }); // bot: pretend success
    return NextResponse.json({ error: issue ? `${String(issue.path[0])}: ${issue.message}` : 'Please check the form.' }, { status: 400 });
  }
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || req.headers.get('x-real-ip') || 'unknown';
  if (!(await allowed(ip))) return NextResponse.json({ error: 'Too many messages from your network. Please email us directly.' }, { status: 429 });
  if (!emailConfigured()) {
    return NextResponse.json({ error: `Our form is offline right now. Please email ${PILOT_CONTACT.email}.` }, { status: 503 });
  }

  const f = parsed.data;
  const rows: [string, string][] = [['Name', f.name], ['Email', f.email], ['Company', f.company], ['Role', f.role || '-'], ['Interested in', f.interest], ['Agents / scale', f.agents || '-']];
  const text = `${rows.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\n${f.message}\n`;
  const html = `<table>${rows.map(([k, v]) => `<tr><td><b>${esc(k)}</b></td><td>${esc(v)}</td></tr>`).join('')}</table><p style="white-space:pre-wrap">${esc(f.message)}</p>`;
  const ok = await sendEmail({
    to: process.env.PILOT_INBOX?.trim() || PILOT_CONTACT.email,
    subject: `Pilot enquiry: ${f.company} (${f.interest})`,
    text, html, replyTo: f.email,
  });
  if (!ok) return NextResponse.json({ error: `We could not send your message. Please email ${PILOT_CONTACT.email}.` }, { status: 502 });
  return NextResponse.json({ ok: true });
}
