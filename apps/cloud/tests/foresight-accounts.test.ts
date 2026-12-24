import { readFileSync } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi, beforeAll } from 'vitest';
import { betterForesightPlan, FREE_LIMITS, foresightPlanFor, openKey, sealKey, PLAN_QUOTA, SHADOW_ONLY_PLANS } from '@/lib/foresight/accounts';
import { FORESIGHT_MIGRATION } from '@/lib/foresight/schema';

describe('Foresight-L plans and keys', () => {
  it('follows the workspace tier; free gets none', () => {
    expect(foresightPlanFor('pro')).toBe('starter');
    expect(foresightPlanFor('team')).toBe('team');
    expect(foresightPlanFor('enterprise')).toBe('enterprise');
    expect(foresightPlanFor('free')).toBeNull();
    expect(PLAN_QUOTA.starter).toBe(5_000);
    expect(SHADOW_ONLY_PLANS.has('starter')).toBe(false); // Developer Pro can block
    expect(SHADOW_ONLY_PLANS.has('team')).toBe(false);
    expect(PLAN_QUOTA.team).toBe(250_000); // lowered from 1,000,000 on 14 Dec 2026 (standalone API plans launched)
  });
  it('has a capped free tier that every paid plan beats', () => {
    expect(PLAN_QUOTA.free).toBe(1_000);
    expect(FREE_LIMITS).toEqual({ decisionsPerMonth: 1_000, tokensPerMonth: 500_000, tokensPerDecision: 4_000, batch: 4, requestsPerSecond: 1 });
    expect(FREE_LIMITS.decisionsPerMonth).toBe(PLAN_QUOTA.free);
    for (const paid of ['starter', 'team', 'api_starter', 'api_growth', 'api_scale', 'enterprise'] as const) {
      expect(betterForesightPlan('free', paid)).toBe(paid);
    }
  });
  it('stores keys encrypted and refuses a tampered or foreign one', () => {
    const env = { FORESIGHT_KEY_SECRET: 's3cret' } as unknown as NodeJS.ProcessEnv;
    const sealed = sealKey('fsk_abc', env);
    expect(sealed).not.toContain('fsk_abc');
    expect(openKey(sealed, env)).toBe('fsk_abc');
    expect(openKey(sealed, { FORESIGHT_KEY_SECRET: 'other' } as unknown as NodeJS.ProcessEnv)).toBeNull();
    expect(openKey(sealed.slice(0, -2) + 'AA', env)).toBeNull();
  });
  it('migration file matches the self-applied SQL', () => {
    expect(FORESIGHT_MIGRATION.sql).toBe(readFileSync(path.resolve(__dirname, '../db/migrations', FORESIGHT_MIGRATION.name), 'utf8'));
  });
});

const url = process.env.GROWTH_TEST_DATABASE_URL;

describe.skipIf(!url)('Foresight-L accounts against Postgres', () => {
  let acc: typeof import('@/lib/foresight/accounts');
  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    process.env.FORESIGHT_ADMIN_TOKEN = 'a'.repeat(40);
    process.env.FORESIGHT_KEY_SECRET = 'test-secret';
    acc = await import('@/lib/foresight/accounts');
  });

  /** A stand-in for the API's provisioning endpoints. */
  function fakeApi() {
    const tenants = new Map<string, { tenant: string; plan: string; status: string; keys: string[] }>();
    const calls: string[] = [];
    const api = vi.fn(async (p: string, initArg: { method?: string; body?: unknown } = {}) => {
      const init = initArg as { method?: string; body?: Record<string, unknown> };
      const method = init.method ?? (init.body ? 'POST' : 'GET');
      calls.push(`${method} ${p}`);
      if (method === 'POST' && p === '/admin/v1/tenants') {
        const ext = String(init.body!.external_id);
        const t = tenants.get(ext);
        if (t) return { status: 200, body: { tenant: t.tenant, plan: t.plan, status: t.status } };
        const key = `fsk_${randomUUID()}`;
        tenants.set(ext, { tenant: `t_${ext}`, plan: String(init.body!.plan), status: 'active', keys: [key] });
        return { status: 200, body: { tenant: `t_${ext}`, plan: init.body!.plan, status: 'active', key } };
      }
      const m = /^\/admin\/v1\/tenants\/([^/]+)(\/keys)?$/.exec(p);
      const t = m ? tenants.get(decodeURIComponent(m[1]!)) : undefined;
      if (!t) return { status: 404, body: null };
      if (m![2]) {
        const key = `fsk_${randomUUID()}`;
        t.keys = [key];
        return { status: 200, body: { tenant: t.tenant, plan: t.plan, status: t.status, key } };
      }
      if (method === 'PATCH') Object.assign(t, init.body);
      return { status: 200, body: { tenant: t.tenant, plan: t.plan, status: t.status, usage: { month: '2026-12', used: 3, quota: 50000 } } };
    });
    return { api, tenants, calls };
  }

  it('creates a tenant and key once for a paying workspace, then only syncs', async () => {
    const owner = `org-${randomUUID()}`;
    const { api, tenants, calls } = fakeApi();
    const first = await acc.ensureForesight({ ownerId: owner, tier: 'pro', name: 'Acme' }, api);
    expect(first).toMatchObject({ ok: true, created: true, account: { plan: 'starter', hasKey: true } });
    const key = await acc.revealForesightKey(owner);
    expect(key).toBe(tenants.get(owner)!.keys[0]);
    const again = await acc.ensureForesight({ ownerId: owner, tier: 'pro', name: 'Acme' }, api);
    expect(again).toMatchObject({ ok: true, created: false });
    expect(calls).toEqual([`POST /admin/v1/tenants`]);
  });

  it('upgrades the plan, suspends when the plan lapses, and rotates keys', async () => {
    const owner = `org-${randomUUID()}`;
    const { api, tenants } = fakeApi();
    await acc.ensureForesight({ ownerId: owner, tier: 'pro', name: 'B' }, api);
    await acc.ensureForesight({ ownerId: owner, tier: 'team', name: 'B' }, api);
    expect(tenants.get(owner)!.plan).toBe('team');
    expect((await acc.foresightAccount(owner))!.plan).toBe('team');
    const old = await acc.revealForesightKey(owner);
    await acc.rotateForesightKey(owner, api);
    const fresh = await acc.revealForesightKey(owner);
    expect(fresh).not.toBe(old);
    expect(fresh).toBe(tenants.get(owner)!.keys[0]);
    expect(await acc.ensureForesight({ ownerId: owner, tier: 'free', name: 'B' }, api)).toMatchObject({ ok: false, reason: 'not-paid' });
    expect(tenants.get(owner)!.status).toBe('suspended');
    expect(await acc.revealForesightKey(owner)).toBeNull();
    expect(await acc.ensureForesight({ ownerId: owner, tier: 'team', name: 'B' }, api)).toMatchObject({ ok: true });
    expect(tenants.get(owner)!.status).toBe('active');
  });

  it('sends the paid-through date on create and on every renewal, so a lapsed plan stops at the API', async () => {
    const owner = `org-${randomUUID()}`;
    const { api, tenants, calls } = fakeApi();
    const until = new Date('2027-01-14T00:00:00Z');
    await acc.ensureForesight({ ownerId: owner, tier: 'free', name: 'D', plan: 'api_growth', paidUntil: until }, api);
    expect(tenants.get(owner)!.plan).toBe('api_growth');
    const renewed = new Date('2027-02-13T00:00:00Z');
    await acc.ensureForesight({ ownerId: owner, tier: 'free', name: 'D', plan: 'api_growth', paidUntil: renewed }, api);
    expect((tenants.get(owner) as unknown as { paid_until: number }).paid_until).toBe(Math.floor(renewed.getTime() / 1000));
    expect(calls.at(-1)).toBe(`PATCH /admin/v1/tenants/${encodeURIComponent(owner)}`);
    await acc.ensureForesight({ ownerId: owner, tier: 'free', name: 'D', plan: null, paidUntil: null }, api);
    expect(tenants.get(owner)!.status).toBe('suspended');
  });

  it('gives a workspace on the free tier a free key with no end date, and upgrades it in place', async () => {
    const owner = `org-${randomUUID()}`;
    const { api, tenants, calls } = fakeApi();
    expect(await acc.ensureForesight({ ownerId: owner, tier: 'free', name: 'F', plan: 'free', paidUntil: null }, api)).toMatchObject({
      ok: true,
      created: true,
      account: { plan: 'free', hasKey: true },
    });
    expect(tenants.get(owner)!.plan).toBe('free');
    expect((tenants.get(owner) as unknown as { paid_until: number }).paid_until).toBe(0);
    const key = await acc.revealForesightKey(owner);
    await acc.ensureForesight({ ownerId: owner, tier: 'free', name: 'F', plan: 'api_starter', paidUntil: new Date('2027-01-24T00:00:00Z') }, api);
    expect(tenants.get(owner)!.plan).toBe('api_starter');
    expect(await acc.revealForesightKey(owner)).toBe(key); // same key after upgrading
    expect(calls[0]).toBe('POST /admin/v1/tenants');
  });

  it('gives an owner with no plan at all nothing and never calls the API', async () => {
    const { api } = fakeApi();
    expect(await acc.ensureForesight({ ownerId: `org-${randomUUID()}`, tier: 'free', name: 'C' }, api)).toMatchObject({ ok: false, reason: 'not-paid' });
    expect(api).not.toHaveBeenCalled();
  });
});
