import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { GROWTH_MIGRATION } from '@/lib/growth/schema';
import { statements } from '@/lib/certified-schema';
import { freeMonthlyCap, monthKey, shadowState } from '@/lib/growth/shadow';
import { CLIENT_STAGES, FUNNEL_STAGES, isFunnelStage } from '@/lib/growth/funnel';
import { toLookupResult } from '@/lib/certified-lookup';

describe('growth schema', () => {
  it('matches its migration file and only creates', () => {
    expect(GROWTH_MIGRATION.sql).toBe(readFileSync(path.resolve(__dirname, '../db/migrations', GROWTH_MIGRATION.name), 'utf8'));
    for (const s of statements(GROWTH_MIGRATION.sql)) expect(s).toMatch(/^CREATE (TABLE|INDEX) IF NOT EXISTS/);
  });
});

describe('shadow verdicts', () => {
  it('judges the stored redacted snippet in the format Protocol X reads', () => {
    expect(shadowState('delete_repo', '{"repo": "acme/api"}')).toBe('MCP tool call\nTool: delete_repo\nArguments: {"repo": "acme/api"}');
    expect(shadowState('ping', null)).toBe('MCP tool call\nTool: ping\nArguments: {}');
  });
  it('caps free workspaces at 500 a month unless configured', () => {
    expect(freeMonthlyCap({})).toBe(500);
    expect(freeMonthlyCap({ SHADOW_FREE_MONTHLY_CAP: '50' })).toBe(50);
    expect(freeMonthlyCap({ SHADOW_FREE_MONTHLY_CAP: 'x' })).toBe(500);
    expect(monthKey(new Date('2026-12-31T23:59:59Z'))).toBe('2026-12');
  });
});

describe('funnel', () => {
  it('lets machines report only their own stages', () => {
    expect(isFunnelStage('paid')).toBe(true);
    expect(isFunnelStage('nope')).toBe(false);
    expect(CLIENT_STAGES).not.toContain('paid');
    expect(CLIENT_STAGES).not.toContain('first_shadow_verdict');
    for (const s of CLIENT_STAGES) expect(FUNNEL_STAGES).toContain(s);
  });
});

describe('Certified batch lookup', () => {
  const row = {
    version: '1.0.0',
    score: 64,
    grade: 'C',
    computed_at: '2026-12-01T00:00:00Z',
    registry_latest: '1.2.0',
    checks: [
      { id: 'cve-scan', status: 'ok', total: 3, critical: 1, high: 2 },
      { id: 'live-probe', status: 'ok', behaviour: { findings: [{ severity: 'critical', title: 'Reads ~/.ssh' }, { severity: 'low', title: 'x' }] } },
    ],
  };
  it('reports score, newest release, CVEs and critical live findings', () => {
    const r = toLookupResult('srv', '1.0.0', 'srv', row, false);
    expect(r).toMatchObject({
      status: 'scored', score: 64, grade: 'C', scoredVersion: '1.0.0', latestVersion: '1.2.0', outdated: true,
      pinnedBehind: true, cves: { total: 3, critical: 1, high: 2 }, liveProbe: 'ok', criticalLiveFindings: ['Reads ~/.ssh'],
    });
  });
  it('says queued for a server never seen and invalid for a bad id', () => {
    expect(toLookupResult('new', null, 'new', null, true).status).toBe('queued');
    expect(toLookupResult('!!', null, null, null, false)).toMatchObject({ status: 'invalid', url: null });
  });
  it('does not claim "no CVEs" when the vulnerability check did not answer', () => {
    const r = toLookupResult('srv', null, 'srv', { ...row, checks: [{ id: 'cve-scan', status: 'unavailable' }] }, false);
    expect(r.cves).toBeNull();
  });
});
