import { createHash } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';
import { z } from 'zod';
import { emailConfigured, sendEmail } from '@/lib/email';
import { PILOT_CONTACT } from '@/lib/product-links';

/**
 * Foresight-L early-access waitlist from /foresight. Validated, rate limited per IP (5 an hour), and delivered by
 * email to the founder with the visitor's address as reply-to. Nothing is stored. A filled honeypot is accepted silently.
 */

const SURFACES = ['Shell & code', 'Databases', 'Payments', 'Email', 'SaaS APIs', 'MCP servers', 'Cloud & identity', 'Browser'] as const;

const Body = z.object({
  email: z.string().trim().email().max(200),
  name: z.string().trim().max(120).optional().default(''),
  company: z.string().trim().max(160).optional().default(''),
  role: z.string().trim().max(120).optional().default(''),
  surfaces: z.array(z.enum(SURFACES)).max(SURFACES.length).optional().default([]),
  website: z.string().max(0).optional().default(''), // honeypot: must stay empty
});

let limiter: Ratelimit | null | undefined;
const memory = new Map<string, number[]>();

async function allowed(ip: string): Promise<boolean> {
  const key = createHash('sha256').update(ip).digest('hex').slice(0, 32);
  if (limiter === undefined) {
    const url = process.env.UPSTASH_REDIS_REST_URL, token = process.env.UPSTASH_REDIS_REST_TOKEN;
    limiter = url && token ? new Ratelimit({ redis: new Redis({ url, token }), limiter: Ratelimit.slidingWindow(5, '1 h'), prefix: 'mastyf-ai:cloud:waitlist' }) : null;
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
    return NextResponse.json({ error: issue?.path[0] === 'email' ? 'Please enter a valid work email.' : 'Please check the form.' }, { status: 400 });
  }
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || req.headers.get('x-real-ip') || 'unknown';
  if (!(await allowed(ip))) return NextResponse.json({ error: 'Too many sign-ups from your network. Please email us directly.' }, { status: 429 });
  if (!emailConfigured()) {
    return NextResponse.json({ error: `Our form is offline right now. Please email ${PILOT_CONTACT.email}.` }, { status: 503 });
  }

  const f = parsed.data;
  const rows: [string, string][] = [
    ['Email', f.email], ['Name', f.name || '-'], ['Company', f.company || '-'], ['Role', f.role || '-'],
    ['Agents act in', f.surfaces.length ? f.surfaces.join(', ') : '-'],
  ];
  const text = `Foresight-L 1B waitlist sign-up\n\n${rows.map(([k, v]) => `${k}: ${v}`).join('\n')}\n`;
  const html = `<p><b>Foresight-L 1B waitlist sign-up</b></p><table>${rows.map(([k, v]) => `<tr><td><b>${esc(k)}</b></td><td>${esc(v)}</td></tr>`).join('')}</table>`;
  const ok = await sendEmail({
    to: process.env.PILOT_INBOX?.trim() || PILOT_CONTACT.email,
    subject: `Foresight-L 1B waitlist: ${f.company || f.email}`,
    text, html, replyTo: f.email,
  });
  if (!ok) return NextResponse.json({ error: `We could not add you. Please email ${PILOT_CONTACT.email}.` }, { status: 502 });
  return NextResponse.json({ ok: true });
}
