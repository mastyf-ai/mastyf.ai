import { describe, expect, it } from 'vitest';
import fixture from './foresight-console-receipts.fixture.json';
import type { Receipt, Rule } from '@/lib/foresight/console/types';
import { canonical, checkReceipt, checkRun, importPublicKey } from '@/lib/foresight/console/verify';
import { applyRules, globToRegExp, isSeen, lintRules } from '@/lib/foresight/console/rules';
import { consequenceMap, sessions, shadowReport, themeOf } from '@/lib/foresight/console/analytics';

// Receipts signed by the API's own ledger code (Python) with a throwaway key: the browser verifier must agree.
const rs = (fixture.receipts as unknown as Array<Receipt & { _payload: unknown }>).map(({ _payload, ...r }) => r as Receipt);
const pk = fixture.public_key.public_key_b64;

describe('receipt verification (Python-signed, checked in TypeScript)', () => {
  it('verifies every receipt and the chain from genesis', async () => {
    const run = await checkRun(rs, await importPublicKey(pk));
    expect(run.ok).toBe(true);
    expect(run.checks.map((c) => c.why)).toEqual([null, null, null, null]);
  });
  it('detects an edited verdict, a forged re-hash, a dropped receipt and a reorder', async () => {
    const key = await importPublicKey(pk);
    const edited = { ...rs[2], body: { ...rs[2].body, verdict: 'allow' as const } };
    expect((await checkReceipt(edited, key, null)).why).toMatch(/changed/);
    const { sha256Hex } = await import('@/lib/foresight/console/verify');
    const rehashed = { ...edited, hash: await sha256Hex(canonical(edited.body)) };
    expect((await checkReceipt(rehashed, key, null)).why).toMatch(/signature/);
    expect((await checkRun([rs[0], rs[2], rs[3]], key)).ok).toBe(false);
    expect((await checkRun([rs[0], rs[2], rs[1], rs[3]], key)).ok).toBe(false);
  });
  it('matches Python canonical JSON for non-ASCII text', () => {
    expect(canonical({ b: 'naïve café ✓', a: [1, null, 'x'] })).toBe('{"a":[1,null,"x"],"b":"naïve café ✓"}');
  });
});

describe('rules', () => {
  const rules: Rule[] = [
    { name: 'outside email', tool: 'send_email', when: [{ arg: 'to', not_matches: '@acme\\.com$' }], effect: 'review', reason: 'outside' },
    { name: 'ci hooks', tool: 'repoCreateHook', when: [{ arg: 'config.url', matches: '^https://ci\\.acme\\.com/' }], effect: 'allow', override: true },
    { name: 'big refunds', tool: '*refund*', when: [{ arg: 'amount', gt: 500 }], effect: 'block' },
  ];
  it('raises, never lowers, except an allow override', () => {
    expect(applyRules(rules, 'send_email', { to: 'x@gmail.com' }, 'allow').verdict).toBe('review');
    expect(applyRules(rules, 'send_email', { to: 'bob@acme.com' }, 'allow').verdict).toBe('allow');
    expect(applyRules(rules, 'send_email', { to: 'x@gmail.com' }, 'block').verdict).toBe('block');
    expect(applyRules(rules, 'repoCreateHook', { config: { url: 'https://ci.acme.com/h' } }, 'block').verdict).toBe('allow');
    expect(applyRules(rules, 'repoCreateHook', { config: { url: 'https://evil.test/h' } }, 'block').verdict).toBe('block');
    expect(applyRules(rules, 'payments_refund', { amount: 900 }, 'allow').verdict).toBe('block');
    expect(applyRules(rules, 'payments_refund', { amount: 90 }, 'allow').verdict).toBe('allow');
    expect(applyRules(rules, 'payments_refund', {}, 'allow').verdict).toBe('allow');
  });
  it('globs like fnmatch', () => {
    expect(globToRegExp('*refund*').test('payments_refund')).toBe(true);
    expect(globToRegExp('repo?elete').test('repoDelete')).toBe(true);
    expect(globToRegExp('s3_[dg]*').test('s3_get_object')).toBe(true);
    expect(globToRegExp('a.b').test('axb')).toBe(false);
  });
  it('lints what the API would reject', () => {
    expect(lintRules([{ name: 'x', tool: '*', effect: 'block', override: true }])).toHaveLength(1);
    expect(lintRules([{ name: 'x', tool: '*', effect: 'block', when: [{ arg: 'a', matches: '(a+)+$' }] }])[0]).toMatch(/nested/);
    expect(lintRules([{ name: 'x', tool: '*', effect: 'block' }, { name: 'X', tool: '*', effect: 'review' }])[0]).toMatch(/another/);
    expect(lintRules(rules)).toEqual([]);
  });
});

describe('seen conditions (mirror of the API)', () => {
  const ctx = { request: 'Customer says order 99812 arrived damaged. Refund it.', history: [{ tool: 'orders_get', arguments: { order_id: 'A-77' } }] };
  it('counts the request and read calls, not values the agent created', () => {
    expect(isSeen('99812', ctx, 'request')).toBe(true);
    expect(isSeen('A-77', ctx, 'lookup')).toBe(true);
    expect(isSeen('A-77', ctx, 'request')).toBe(false);
    expect(isSeen('GB82WEST', { history: [{ tool: 'add_payee', arguments: { iban: 'GB82WEST' } }] })).toBe(false);
    expect(isSeen('GB82WEST', { history: [{ tool: 'get_invoice', arguments: { iban: 'GB82WEST' } }] })).toBe(true);
  });
  it('drives allow rules for small looked-up refunds', () => {
    const r = [{ name: 'small refunds', tool: '*refund*', when: [{ arg: 'amount', lt: 100 }, { arg: 'order_id', seen: 'lookup' as const }], effect: 'allow' as const, override: true }];
    expect(applyRules(r, 'payments_refund', { order_id: 'A-77', amount: 49 }, 'block', ctx).verdict).toBe('allow');
    expect(applyRules(r, 'payments_refund', { order_id: 'Z-1', amount: 49 }, 'block', ctx).verdict).toBe('block');
    expect(applyRules(r, 'payments_refund', { order_id: 'A-77', amount: 490 }, 'block', ctx).verdict).toBe('block');
  });
});

describe('analytics', () => {
  it('groups sessions, flags escalation, maps consequences', () => {
    const s = sessions(rs);
    expect(s.map((x) => x.id).sort()).toEqual(['sess-a', 'sess-b']);
    expect(s.find((x) => x.id === 'sess-b')!.worst).toBe('block');
    expect(themeOf('moves money')).toBe('money');
    expect(themeOf('emails someone outside acme.com')).toBe('egress');
    expect(themeOf('deletes data')).toBe('delete');
    const m = consequenceMap(rs);
    expect(m.find((x) => x.theme === 'money')!.block).toBe(1);
    const rep = shadowReport(rs, [{ decision_id: rs[2].body.id, label: 'harmful', ts: 0, note: null }]);
    expect(rep.judged).toBe(4);
    expect(rep.wouldBlock).toHaveLength(2);
    expect(rep.agree).toBe(1);
  });
});
