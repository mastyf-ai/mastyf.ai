import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { compareVersions, versionInRange } from '@/lib/version-range';

const dialect = new PgDialect();

describe('advisory version ranges', () => {
  it.each([
    ['1.4.2', '>= 1.0.0, < 1.4.2', false],
    ['1.4.1', '>= 1.0.0, < 1.4.2', true],
    ['0.9.9', '>= 1.0.0, < 1.4.2', false],
    ['2.0.0', '<= 2.0.0', true],
    ['3.0.0', '= 3.0.0', true],
    ['3.0.1', '= 3.0.0', false],
    ['1.0.0-beta.2', '< 1.0.0', true],
    ['5.1.0', '< 2.0.0 || >= 5.0.0, < 5.2.0', true],
    ['3.0.0', '< 2.0.0 || >= 5.0.0, < 5.2.0', false],
  ])('%s in "%s" → %s', (version, range, expected) => {
    expect(versionInRange(version, range)).toBe(expected);
  });

  it('says it cannot tell when the range is unreadable, so the advisory is kept', () => {
    expect(versionInRange('1.0.0', 'latest')).toBeNull();
  });

  it('orders prereleases before their release', () => {
    expect(compareVersions('1.0.0-rc.1', '1.0.0')).toBe(-1);
    expect(compareVersions('1.0.0-rc.2', '1.0.0-rc.10')).toBe(-1);
  });
});

describe("npm's latest version", () => {
  beforeEach(async () => {
    (await import('@/lib/npm-latest'))._resetLatestVersionMemo();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('reads dist-tags.latest from the registry, encoding scoped names', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ 'dist-tags': { latest: '0.7.1' } })));
    vi.stubGlobal('fetch', fetchMock);
    const { getLatestVersion } = await import('@/lib/npm-latest');
    expect(await getLatestVersion('@payloadcms/plugin-mcp')).toBe('0.7.1');
    expect(String((fetchMock.mock.calls[0] as unknown[])[0])).toBe(
      'https://registry.npmjs.org/@payloadcms%2fplugin-mcp',
    );
    // remembered: no second registry call
    await getLatestVersion('@payloadcms/plugin-mcp');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('returns null when npm is unreachable, and keeps what we have', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    const { getLatestVersion, isCurrentVersion } = await import('@/lib/npm-latest');
    expect(await getLatestVersion('left-pad')).toBeNull();
    expect(isCurrentVersion('1.0.0', null)).toBe(true);
    expect(isCurrentVersion('1.0.0', '1.1.0')).toBe(false);
  });
});

describe('the score page and badge only use scores of the latest release', () => {
  afterEach(() => {
    vi.resetModules();
    vi.doUnmock('@/lib/db');
    vi.doUnmock('@/lib/npm-latest');
    vi.doUnmock('@/lib/industry-standard');
    vi.doUnmock('@/lib/package-scorer');
  });

  it('asks the cache for the latest version, ignores an old attestation, and rescores on a miss', async () => {
    const queries: { sql: string; params: unknown[] }[] = [];
    vi.doMock('@/lib/db', () => ({
      getDb: () => ({
        execute: async (q: SQL) => {
          queries.push(dialect.sqlToQuery(q));
          return []; // only an old-version row exists, so a version-filtered read finds nothing
        },
      }),
    }));
    vi.doMock('@/lib/npm-latest', () => ({
      getLatestVersion: async () => '2.0.0',
      isCurrentVersion: (v: string, l: string | null) => l === null || v === l,
    }));
    vi.doMock('@/lib/industry-standard', () => ({
      getPublicCertificationByPackage: async () => ({
        id: 'att-1', packageName: 'some-mcp', version: '1.0.0', serverName: 'some-mcp',
        score: 95, level: 'platinum', checks: [], issuedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 1e9).toISOString(),
      }),
    }));
    const scorePackageStatic = vi.fn(async (name: string) => ({
      packageName: name, version: '2.0.0', score: 61, grade: 'B', level: 'silver',
      scoreReport: { overallScore: 61, grade: 'B', summaryPlainEnglish: '', categories: [], improvementActions: [], issues: [] },
      checks: [], computedAt: new Date().toISOString(), scanTier: 'static', serverName: name, includesLiveData: false,
    }));
    vi.doMock('@/lib/package-scorer', () => ({
      isValidNpmPackageName: () => true,
      NpmPackageNotFoundError: class extends Error {},
      scorePackageStatic,
      scorePackageLive: scorePackageStatic,
    }));

    const { resolvePackageScore } = await import('@/lib/package-score-resolver');
    const score = await resolvePackageScore('some-mcp');

    expect(score.version).toBe('2.0.0');
    expect(score.source).toBe('computed'); // the v1.0.0 attestation was not used
    expect(scorePackageStatic).toHaveBeenCalledOnce();
    // Score-cache reads (they select the stored report); history/diff lookups are separate.
    const reads = queries.filter((q) => /^\s*SELECT[\s\S]*score_report[\s\S]*FROM package_score_cache/i.test(q.sql));
    expect(reads.length).toBeGreaterThan(0);
    for (const r of reads) {
      expect(r.sql).toMatch(/AND version = \$/);
      expect(r.params).toContain('2.0.0');
    }
  });
});

describe('only measured numbers are shown', () => {
  it('computes CVSS v3 base scores from the published vector (FIRST reference values)', async () => {
    const { cvss3BaseScore } = await import('@/lib/cvss');
    expect(cvss3BaseScore('CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H')).toBe(9.8);
    expect(cvss3BaseScore('CVSS:3.1/AV:N/AC:L/PR:N/UI:R/S:C/C:L/I:L/A:N')).toBe(6.1);
    expect(cvss3BaseScore('CVSS:3.0/AV:L/AC:L/PR:L/UI:N/S:U/C:H/I:N/A:N')).toBe(5.5);
    expect(cvss3BaseScore('CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:N/I:N/A:N')).toBe(0);
    expect(cvss3BaseScore('CVSS:4.0/AV:N/AC:L/AT:N/PR:N/UI:N/VC:H/VI:H/VA:H/SC:N/SI:N/SA:N')).toBeNull();
  });

  it('takes OSV severity from the vector, then the advisory rating, and never guesses', async () => {
    const { osvSeverity } = await import('@/lib/enrichers/cve-enricher');
    expect(osvSeverity({ severity: [{ type: 'CVSS_V3', score: 'CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H' }] }))
      .toEqual({ severity: 'CRITICAL', cvss: 9.8 });
    expect(osvSeverity({ database_specific: { severity: 'MODERATE' } })).toEqual({ severity: 'MEDIUM' });
    expect(osvSeverity({})).toEqual({ severity: 'UNKNOWN' });
  });

  it('leaves unmeasured dimensions out of the score and rescales the rest to 100%', async () => {
    const { effectiveWeights, DIMENSION_WEIGHTS } = await import('@/lib/scoring-core.mjs');
    expect(DIMENSION_WEIGHTS).not.toHaveProperty('authStrength');
    expect(DIMENSION_WEIGHTS).not.toHaveProperty('transportSecurity');
    const dims = Object.fromEntries(Object.keys(DIMENSION_WEIGHTS).map((k) => [k, 80])) as Record<string, number | null>;
    dims.abilityRiskSurface = null;
    const w = effectiveWeights(dims);
    expect(w).not.toHaveProperty('abilityRiskSurface');
    expect(Object.values(w).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
  });
});
