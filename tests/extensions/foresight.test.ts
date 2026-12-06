import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createForesightExtension,
  decisionLogPath,
  foresightConfigured,
  judgeWithForesight,
  readForesightUsage,
  resetForesightHistory,
} from '../../src/extensions/foresight.js';
import { setExtensionsForTests } from '../../src/extensions/index.js';
import { evaluateToolCallDefense } from '../../src/proxy/tool-call-defense-orchestrator.js';
import type { PolicyEngine } from '../../src/policy/policy-engine.js';
import { resetToolRegistrationGateForTests } from '../../src/proxy/tool-registration-gate.js';

const reply = (body: Record<string, unknown>, status = 200) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));
const decision = (verdict: string, enforce = verdict) => ({
  id: 'dec_1', verdict, risk: verdict === 'block' ? 'critical' : 'low', reasons: verdict === 'allow' ? [] : ['moves money'], mode: 'enforce', enforce,
});
const call = { sessionKey: 's1', serverName: 'payments', toolName: 'create_transfer', arguments: { payee_id: 9, amount: 98000 } };
const asFetch = (f: unknown) => f as typeof fetch;

let home: string;
beforeEach(() => {
  resetForesightHistory();
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'foresight-'));
});
afterEach(() => {
  fs.rmSync(home, { recursive: true, force: true });
  setExtensionsForTests([]);
  vi.unstubAllEnvs();
});

describe('Foresight-L extension', () => {
  it('is off without a key and sends nothing', async () => {
    const f = reply(decision('block'));
    expect(foresightConfigured({})).toBe(false);
    expect(await judgeWithForesight(call, { env: {}, fetchImpl: asFetch(f), home })).toEqual({ checked: false });
    expect(f).not.toHaveBeenCalled();
  });

  it('blocks on an enforced block verdict, with the reasons and decision id', async () => {
    const out = await judgeWithForesight(call, { env: { MASTYF_FORESIGHT_KEY: 'fsk_t' }, fetchImpl: asFetch(reply(decision('block'))), home });
    expect(out).toMatchObject({ checked: true, block: true, rule: 'foresight-l:block' });
    if (out.checked && out.block) expect(out.reason).toContain('moves money. Decision dec_1');
  });

  it('never blocks in shadow mode', async () => {
    const out = await judgeWithForesight(call, { env: { MASTYF_FORESIGHT_KEY: 'fsk_t' }, fetchImpl: asFetch(reply(decision('block', 'allow'))), home });
    expect(out).toMatchObject({ checked: true, block: false });
  });

  it('review blocks by default and can be set to allow', async () => {
    const env = { MASTYF_FORESIGHT_KEY: 'fsk_t' };
    expect(await judgeWithForesight(call, { env, fetchImpl: asFetch(reply(decision('review'))), home })).toMatchObject({ block: true });
    expect(await judgeWithForesight(call, { env: { ...env, MASTYF_FORESIGHT_REVIEW: 'allow' }, fetchImpl: asFetch(reply(decision('review'))), home })).toMatchObject({ block: false });
  });

  it('fails open by default and closed when set; refuses plain http to a remote host', async () => {
    const down = vi.fn(async () => {
      throw new Error('ECONNREFUSED');
    });
    const env = { MASTYF_FORESIGHT_KEY: 'fsk_t' };
    expect(await judgeWithForesight(call, { env, fetchImpl: asFetch(down), home })).toMatchObject({ checked: true, block: false, failed: true });
    expect(await judgeWithForesight(call, { env: { ...env, MASTYF_FORESIGHT_FAIL: 'closed' }, fetchImpl: asFetch(down), home })).toMatchObject({ block: true, rule: 'foresight-l:unavailable' });
    const f = reply(decision('allow'));
    await judgeWithForesight(call, { env: { ...env, MASTYF_FORESIGHT_URL: 'http://evil.example' }, fetchImpl: asFetch(f), home });
    expect(f).not.toHaveBeenCalled();
  });

  it('a used-up allowance never blocks, even when failing closed, and says so once', async () => {
    const warnings: string[] = [];
    const quota = vi.fn(async () => new Response(JSON.stringify({ detail: 'monthly quota reached (5000/5000); upgrade at mastyf.ai/pricing' }), { status: 429 }));
    const env = { MASTYF_FORESIGHT_KEY: 'fsk_t', MASTYF_FORESIGHT_FAIL: 'closed' };
    for (let i = 0; i < 2; i++) {
      const out = await judgeWithForesight(call, { env, fetchImpl: asFetch(quota), home, warn: (m) => warnings.push(m) });
      expect(out).toMatchObject({ checked: true, block: false, quotaExhausted: true });
    }
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('used up');
    expect(readForesightUsage(home)).toMatchObject({ used: 5000, quota: 5000, exhausted: true });
  });

  it('warns at 80% of the allowance', async () => {
    const warnings: string[] = [];
    const near = reply({ ...decision('allow'), usage: { used: 4000, quota: 5000 } });
    await judgeWithForesight(call, { env: { MASTYF_FORESIGHT_KEY: 'fsk_t' }, fetchImpl: asFetch(near), home, warn: (m) => warnings.push(m) });
    expect(warnings).toEqual([expect.stringContaining('80%')]);
    expect(readForesightUsage(home)).toMatchObject({ used: 4000, quota: 5000, exhausted: false });
  });

  it('sends the session history and the key as a bearer token, and logs decisions without arguments', async () => {
    const f = reply(decision('allow'));
    const env = { MASTYF_FORESIGHT_KEY: 'fsk_t' };
    await judgeWithForesight({ ...call, toolName: 'add_payee', arguments: { name: 'x' } }, { env, fetchImpl: asFetch(f), home });
    await judgeWithForesight(call, { env, fetchImpl: asFetch(f), home });
    const [url, init] = f.mock.calls[1] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.mastyf.ai/v1/judge');
    const body = JSON.parse(String(init.body));
    expect(body.history).toEqual([{ tool: 'add_payee', arguments: { name: 'x' } }]);
    expect(body.mode).toBe('shadow');
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer fsk_t');
    const log = fs.readFileSync(decisionLogPath(home), 'utf8');
    expect(log.trim().split('\n')).toHaveLength(2);
    expect(log).not.toContain('98000');
  });
});

describe('the final judgement in the tool-call checks', () => {
  const policy = {
    getMode: () => 'block',
    evaluateAsync: vi.fn(async () => ({ action: 'pass', rule: 'allow', reason: 'ok' })),
  } as unknown as PolicyEngine;
  const input = { serverName: 'payments', toolName: 'create_transfer', arguments: { amount: 98000 }, requestId: '1', requestTokens: 10, tenantId: 'default' };

  beforeEach(() => {
    vi.stubEnv('MASTYF_AI_SEMANTIC_ASYNC', 'false');
    vi.stubEnv('MASTYF_AI_SEMANTIC_SYNC_REQUEST', 'false');
    resetToolRegistrationGateForTests();
  });

  it('blocks a call every local layer allowed when Foresight-L says block', async () => {
    vi.stubEnv('MASTYF_FORESIGHT_KEY', 'fsk_t');
    vi.stubEnv('MASTYF_FORESIGHT_LOG', 'false');
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify(decision('block')), { status: 200 }));
    setExtensionsForTests([createForesightExtension()]);
    const out = await evaluateToolCallDefense(input, { policyEngine: policy });
    expect(out).toMatchObject({ allowed: false, phase: 'semantic', rule: 'foresight-l:block' });
    fetchSpy.mockRestore();
  });

  it('allows it when Foresight-L allows, and asks nothing when no judge is loaded', async () => {
    setExtensionsForTests([]);
    expect((await evaluateToolCallDefense(input, { policyEngine: policy })).allowed).toBe(true);
    setExtensionsForTests([{ name: 'x', judgeToolCall: async () => null }]);
    expect((await evaluateToolCallDefense(input, { policyEngine: policy })).allowed).toBe(true);
  });
});
