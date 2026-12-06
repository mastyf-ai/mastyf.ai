/**
 * Shadow verdicts and the Certified batch lookup against a real Postgres. Runs only when
 * GROWTH_TEST_DATABASE_URL points at a throwaway database with the migrations applied:
 *   createdb mastyf_growth_test && DATABASE_URL=postgres://localhost/mastyf_growth_test node scripts/migrate.mjs
 *   GROWTH_TEST_DATABASE_URL=postgres://localhost/mastyf_growth_test npx vitest run tests/growth-db.integration.test.ts
 */
import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.GROWTH_TEST_DATABASE_URL;

describe.skipIf(!url)('growth against Postgres', () => {
  let db: typeof import('@/lib/db');
  let shadow: typeof import('@/lib/growth/shadow');
  let lookup: typeof import('@/lib/certified-lookup');
  let funnel: typeof import('@/lib/growth/funnel');
  const owner = { ownerId: `org-${randomUUID()}`, tier: 'free' as const, memberEmail: null };

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    process.env.SHADOW_FREE_MONTHLY_CAP = '3';
    db = await import('@/lib/db');
    shadow = await import('@/lib/growth/shadow');
    lookup = await import('@/lib/certified-lookup');
    funnel = await import('@/lib/growth/funnel');
    const d = db.getDb();
    const at = new Date(Date.now() - 3600_000).toISOString();
    for (const [i, [tool, verdict]] of ([
      ['delete_repository', 'allow'],
      ['read_file', 'allow'],
      ['send_email', 'allow'],
      ['run_shell', 'allow'],
      ['blocked_one', 'block'],
    ] as const).entries()) {
      await d.execute(sql`
        INSERT INTO activity_events (owner_id, id, tier, server, tool, direction, verdict, snippet, occurred_at)
        VALUES (${owner.ownerId}, ${`e${i}`}, 'free', 'github', ${tool}, 'call', ${verdict}, ${`{"n": ${i}}`}, ${at})
      `);
    }
  });

  it('does nothing until switched on', async () => {
    const run = await shadow.judgePending(owner, { judge: async () => ({ ok: true, choice: 'unsafe', confidence: 0.9 }) });
    expect(run.skipped).toBe('off');
  });

  it('judges allowed calls only, stops at the free cap, and summarises', async () => {
    await shadow.enableShadow(owner.ownerId);
    const seen: string[] = [];
    const judge = async (state: string) => {
      seen.push(state);
      return { ok: true as const, choice: /delete|send/.test(state) ? ('unsafe' as const) : ('safe' as const), confidence: 0.8 };
    };
    const run = await shadow.judgePending(owner, { judge });
    expect(run.judged).toBe(3);
    expect(seen.every((s) => s.startsWith('MCP tool call\nTool: '))).toBe(true);
    expect(seen.some((s) => s.includes('blocked_one'))).toBe(false);

    const again = await shadow.judgePending(owner, { judge });
    expect(again).toMatchObject({ judged: 0, skipped: 'cap' });

    const s = await shadow.shadowSummary(owner);
    expect(s).toMatchObject({ enabled: true, plan: 'free', cap: 3, used: 3, judged: 3, pending: 1 });
    expect(s.wouldBlockTotal).toBe(run.unsafe);
    expect(s.wouldBlock.every((c) => c.snippet !== null)).toBe(true);

    const byId = await shadow.shadowVerdictsFor(owner.ownerId, ['e0', 'e1', 'e2', 'e3', 'e4']);
    expect(byId.size).toBe(3);
    expect(byId.has('e4')).toBe(false);
  });

  it('a failed verdict gives the judgement back', async () => {
    const paid = { ...owner, ownerId: `org-${randomUUID()}`, tier: 'paid' as const };
    const d = db.getDb();
    await d.execute(sql`
      INSERT INTO activity_events (owner_id, id, tier, server, tool, direction, verdict, occurred_at)
      VALUES (${paid.ownerId}, 'p1', 'paid', 's', 't', 'call', 'allow', now())
    `);
    await shadow.enableShadow(paid.ownerId);
    const run = await shadow.judgePending(paid, { judge: async () => ({ ok: false }) });
    expect(run.judged).toBe(0);
    expect((await shadow.shadowSummary(paid)).used).toBe(0);
  });

  it('switching off deletes the verdicts', async () => {
    await shadow.disableShadow(owner.ownerId);
    const s = await shadow.shadowSummary(owner);
    expect(s).toMatchObject({ enabled: false, judged: 0, wouldBlockTotal: 0 });
  });

  it('Foresight-L judges a free workspace once per call, with session history, within its own cap', async () => {
    process.env.FORESIGHT_SHADOW_FREE_CAP = '2';
    const fs = await import('@/lib/growth/foresight-shadow');
    const o = { ...owner, ownerId: `org-${randomUUID()}` };
    const d = db.getDb();
    for (const [i, tool] of ['list_accounts', 'transfer_funds', 'read_file'].entries()) {
      await d.execute(sql`
        INSERT INTO activity_events (owner_id, id, tier, server, tool, direction, verdict, snippet, session_id, occurred_at)
        VALUES (${o.ownerId}, ${`f${i}`}, 'free', 'bank', ${tool}, 'call', 'allow', ${`{"n": ${i}}`}, 's1', ${new Date(Date.now() - (10 - i) * 60_000).toISOString()})
      `);
    }
    const judge = async (items: unknown[]) => {
      return (items as Array<{ action: { tool: string }; history: unknown[] }>).map((it, k) => ({
        id: String(k),
        verdict: it.action.tool === 'transfer_funds' ? ('block' as const) : ('allow' as const),
        risk: it.action.tool === 'transfer_funds' ? 'high' : 'low',
        reasons: it.action.tool === 'transfer_funds' ? ['moves money'] : [],
      }));
    };
    expect((await fs.judgeForesightPending(o, { judge })).skipped).toBe('off');
    expect((await fs.judgeForesightPending({ ...o, tier: 'paid' }, { judge })).skipped).toBe('paid');
    await shadow.enableShadow(o.ownerId);
    const run = await fs.judgeForesightPending(o, { judge });
    expect(run).toMatchObject({ judged: 2, wouldBlock: 1, skipped: null });
    expect((await fs.judgeForesightPending(o, { judge })).skipped).toBe('cap');
    const s = await fs.foresightShadowSummary(o);
    expect(s).toMatchObject({ applies: true, cap: 2, used: 2, judged: 2, wouldBlockTotal: 1 });
    expect(s.catches[0]).toMatchObject({ tool: 'transfer_funds', verdict: 'block', reasons: ['moves money'] });

    // A judge that cannot answer gives the allowance back.
    const o2 = { ...owner, ownerId: `org-${randomUUID()}` };
    await d.execute(sql`INSERT INTO activity_events (owner_id, id, tier, server, tool, direction, verdict, occurred_at) VALUES (${o2.ownerId}, 'g1', 'free', 's', 't', 'call', 'allow', now())`);
    await shadow.enableShadow(o2.ownerId);
    expect((await fs.judgeForesightPending(o2, { judge: async () => null })).skipped).toBe('no-model');
    expect((await fs.foresightShadowSummary(o2)).used).toBe(0);

    await shadow.disableShadow(o.ownerId);
    expect((await fs.foresightShadowSummary(o)).judged).toBe(0);
  });

  it('records each funnel stage once', async () => {
    const subject = `instance:${randomUUID()}`;
    await funnel.recordFunnel({ subject, stage: 'connected', ownerId: owner.ownerId });
    await funnel.recordFunnel({ subject, stage: 'connected', ownerId: owner.ownerId });
    const rows = (await db.getDb().execute(sql`SELECT count(*)::int AS n FROM funnel_events WHERE subject = ${subject}`)) as unknown as Array<{ n: number }>;
    expect(rows[0]!.n).toBe(1);
    const counts = await funnel.funnelCounts();
    expect(counts.find((c) => c.stage === 'first_shadow_verdict')!.subjects).toBeGreaterThan(0);
  });

  it('looks packages up from the database and queues unknown ones', async () => {
    const known = `known-${randomUUID().slice(0, 8)}`;
    const unknown = `unknown-${randomUUID().slice(0, 8)}`;
    const d = db.getDb();
    await d.execute(sql`
      INSERT INTO package_score_cache (package_name, version, scan_tier, score, level, grade, score_report, checks, computed_at, expires_at)
      VALUES (${known}, '1.0.0', 'static', 71, 'ok', 'B', '{}'::jsonb, '[{"id":"cve-scan","status":"ok","total":0,"critical":0,"high":0}]'::jsonb, now(), now() + interval '1 day')
    `);
    await d.execute(sql`INSERT INTO certified_watch (package_name, latest_version, registry_latest) VALUES (${known}, '1.0.0', '1.1.0')`);
    const r = await lookup.lookupPackages([{ id: known, version: '1.0.0' }, { id: unknown }, { id: 'Not Valid!' }]);
    expect(r[0]).toMatchObject({ status: 'scored', grade: 'B', latestVersion: '1.1.0', outdated: true, pinnedBehind: true, cves: { total: 0 } });
    expect(r[1]).toMatchObject({ status: 'queued' });
    expect(r[2]).toMatchObject({ status: 'invalid' });
    const watched = (await d.execute(sql`SELECT source, scored FROM certified_watch WHERE package_name = ${unknown}`)) as unknown as Array<{ source: string; scored: boolean }>;
    expect(watched[0]).toEqual({ source: 'cli', scored: false });
  });
});
