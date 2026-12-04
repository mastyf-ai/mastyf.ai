import { PgDialect } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import { parsePackageId, installCommand } from '@/lib/package-ref';
import { diffReleases } from '@/lib/release-diff';
import { recentScoresQueries } from '@/lib/recent-scores';
import { imageCodeFilter } from '@/lib/enrichers/docker-enricher';
import { triageFinding, behavioralScoreFromProbe } from '@/lib/probe/attack-probe.mjs';

const render = (q: Parameters<PgDialect['sqlToQuery']>[0]) => new PgDialect().sqlToQuery(q);

describe('package ids across registries', () => {
  it.each([
    ['@scope/mcp', { ecosystem: 'npm', name: '@scope/mcp', id: '@scope/mcp' }],
    ['pypi:Mcp_Server.Fetch', { ecosystem: 'pypi', name: 'mcp-server-fetch', id: 'pypi:mcp-server-fetch' }],
    ['docker:mcp/fetch', { ecosystem: 'docker', name: 'mcp/fetch', id: 'docker:mcp/fetch' }],
    ['docker:docker.io/library/alpine', { ecosystem: 'docker', name: 'library/alpine', id: 'docker:library/alpine' }],
  ])('%s', (input, expected) => {
    expect(parsePackageId(input)).toEqual(expected);
  });
  it('rejects what is not a package name', () => {
    expect(parsePackageId('../etc/passwd')).toBeNull();
    expect(parsePackageId('docker:ghcr.io/x/y/z')).toBeNull();
  });
  it('pins install commands to the scored release', () => {
    expect(installCommand(parsePackageId('pypi:mcp-server-fetch')!, '1.2.0')).toBe('uvx mcp-server-fetch==1.2.0');
    expect(installCommand(parsePackageId('docker:mcp/fetch')!, 'sha256:ab')).toBe('docker run -i --rm mcp/fetch@sha256:ab');
  });
});

describe('what changed between releases', () => {
  const checks = (over: Record<string, unknown> = {}) => [
    { id: 'dependencies', list: ['zod@^3.0.0', 'undici@^6.0.0'] },
    { id: 'provenance', verified: true },
    { id: 'behavioral-probe', findings: [] },
    { id: 'live-probe', status: 'ok', tools: [{ name: 'read_file', risk: 'medium', descriptionHash: 'aaa' }] },
    ...Object.entries(over).map(([id, v]) => ({ id, ...(v as object) })),
  ];
  it('flags a tool whose definition silently changed (rug pull) and a new high-risk tool', () => {
    const next = checks();
    (next[3] as { tools: unknown[] }).tools = [
      { name: 'read_file', risk: 'medium', descriptionHash: 'bbb' },
      { name: 'run_command', risk: 'high', descriptionHash: 'ccc' },
    ];
    const d = diffReleases({ version: '1.0.0', score: 80, checks: checks() }, { version: '1.1.0', score: 80, checks: next });
    expect(d.tools.redefined).toEqual(['read_file']);
    expect(d.tools.added).toEqual([{ name: 'run_command', risk: 'high' }]);
    expect(d.worsened).toBe(true);
  });
  it('flags lost provenance, a score drop and dependency changes', () => {
    const next = checks();
    (next[0] as { list: string[] }).list = ['zod@^3.1.0', 'axios@^1.0.0'];
    (next[1] as { verified: boolean }).verified = false;
    const d = diffReleases({ version: '1', score: 80, checks: checks() }, { version: '2', score: 70, checks: next });
    expect(d.dependencies).toEqual({ added: ['axios@^1.0.0'], removed: ['undici@^6.0.0'], changed: ['zod@^3.0.0 → zod@^3.1.0'] });
    expect(d.reasons.join(' ')).toMatch(/lost its build provenance/);
    expect(d.reasons.join(' ')).toMatch(/fell by 10/);
  });
  it('does not call an unchanged release worse', () => {
    expect(diffReleases({ version: '1', score: 80, checks: checks() }, { version: '2', score: 81, checks: checks() }).worsened).toBe(false);
  });
});

describe('list filters', () => {
  it('filters on the newest score per package', () => {
    const { list, count } = recentScoresQueries({ limit: 24, offset: 0, ecosystem: 'pypi', noKnownCves: true, provenance: true, liveProbed: true, sort: 'score' });
    for (const q of [list, count]) {
      const { sql } = render(q);
      expect(sql).toMatch(/DISTINCT ON \(package_name\)/);
      expect(sql).toMatch(/LIKE 'pypi:%'/);
      expect(sql).toMatch(/"cve-scan","total":0,"status":"ok"/);
      expect(sql).toMatch(/"provenance","verified":true/);
      expect(sql).toMatch(/"live-probe","status":"ok"/);
    }
    expect(render(list).sql).toMatch(/ORDER BY score DESC/);
  });
});

describe('what the code scan counts', () => {
  it('scans an image\'s own server code, not its third-party dependencies', () => {
    expect(imageCodeFilter('app/server.py')).toBe(true);
    expect(imageCodeFilter('app/.venv/lib/python3.12/site-packages/httpx/_client.py')).toBe(false);
    expect(imageCodeFilter('usr/local/lib/node_modules/@modelcontextprotocol/server-github/dist/index.js')).toBe(true);
    expect(imageCodeFilter('usr/local/lib/node_modules/@modelcontextprotocol/server-github/node_modules/zod/index.js')).toBe(false);
  });
  it('does not score whole-file patterns inside bundles, or findings in tests', () => {
    expect(triageFinding({ id: 'exec-plus-network', file: 'dist/proxy.js', bundled: true } as never).status).toBe('expected-capability');
    expect(triageFinding({ id: 'aws-access-key', file: 'test/fixtures/keys.js' }).status).toBe('likely-false-positive');
    expect(triageFinding({ id: 'aws-access-key', file: 'dist/index.js' }).status).toBe('confirmed-pattern');
  });
  it('removes upheld disputes from the score, and returns null when the scan did not run', () => {
    const probe = { status: 'ok', findings: [{ id: 'aws-access-key', key: 'k1', severity: 'critical', triage: { status: 'confirmed-pattern' } }] } as never;
    expect(behavioralScoreFromProbe(probe)).toBe(50);
    expect(behavioralScoreFromProbe(probe, ['k1'])).toBe(90);
    expect(behavioralScoreFromProbe({ status: 'unable' } as never)).toBeNull();
  });
});
