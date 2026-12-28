import { afterEach, describe, expect, it, vi } from 'vitest';
import { firstName, welcomeEmail, WELCOME_STEPS } from '@/lib/welcome/emails';
import { unsubscribeToken, verifyUnsubscribeToken } from '@/lib/welcome/drip';
import { sendEmail } from '@/lib/email';

const INPUT = { to: 'p@example.com', name: 'Asha Rao', siteUrl: 'https://www.mastyf.ai', unsubscribeUrl: 'https://www.mastyf.ai/api/v1/email/unsubscribe?u=u1&t=abc' };

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('welcome emails', () => {
  it('builds three distinct emails, each with text, html, reply-to and an opt-out link', () => {
    const subjects = new Set<string>();
    for (const step of WELCOME_STEPS) {
      const m = welcomeEmail(step, INPUT);
      subjects.add(m.subject);
      expect(m.to).toBe('p@example.com');
      expect(m.replyTo).toMatch(/@mastyf\.ai$/);
      expect(m.html).toContain('<!DOCTYPE html>');
      expect(m.html).toContain(INPUT.unsubscribeUrl.replace(/&/g, '&amp;'));
      expect(m.text).toContain(INPUT.unsubscribeUrl);
      expect(m.html).toContain('Asha');
    }
    expect(subjects.size).toBe(3);
  });

  it('greets by first name only, and never by an address or junk', () => {
    expect(firstName('Asha Rao')).toBe('Asha');
    expect(firstName('someone@example.com')).toBe('');
    expect(firstName('user123456')).toBe('');
    expect(firstName(null)).toBe('');
    expect(welcomeEmail(1, { ...INPUT, name: null }).html).toContain('Welcome to Mastyf.');
  });

  it('escapes a hostile name', () => {
    const m = welcomeEmail(1, { ...INPUT, name: '<script>x</script>' });
    expect(m.html).not.toContain('<script>');
  });

  it('states the published numbers exactly', () => {
    const day6 = welcomeEmail(3, INPUT);
    expect(day6.html).toContain('52.7% → 12.0%');
    expect(day6.html).toContain('78%');
    expect(day6.html).toContain('0.10');
    expect(day6.html).toContain('1 in 8');
    const day0 = welcomeEmail(1, INPUT);
    expect(day0.html).toContain('1,000 decisions');
    expect(day0.html).not.toMatch(/85 ?ms/);
  });
});

describe('unsubscribe links', () => {
  it('verify for the right user only', async () => {
    const t = await unsubscribeToken('user-1', 'secret');
    expect(await verifyUnsubscribeToken('user-1', t, 'secret')).toBe(true);
    expect(await verifyUnsubscribeToken('user-2', t, 'secret')).toBe(false);
    expect(await verifyUnsubscribeToken('user-1', t, 'other')).toBe(false);
    expect(await verifyUnsubscribeToken('user-1', '', 'secret')).toBe(false);
  });

  it('pass List-Unsubscribe headers through to the provider', async () => {
    vi.stubEnv('RESEND_API_KEY', 're_test');
    const fetchMock = vi.fn(async () => new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await sendEmail({ ...welcomeEmail(1, INPUT), headers: { 'List-Unsubscribe': '<https://x>' } });
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body)).headers).toEqual({ 'List-Unsubscribe': '<https://x>' });
  });
});
