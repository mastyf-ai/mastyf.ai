import { readFileSync } from 'node:fs';
import path from 'node:path';
import { PgDialect } from 'drizzle-orm/pg-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CERTIFIED_MIGRATIONS, statements } from '@/lib/certified-schema';
import { idFromRegistryPackage } from '@/lib/certified-nightly';
import { recentScoresQueries } from '@/lib/recent-scores';

describe('self-applied schema', () => {
  it.each(CERTIFIED_MIGRATIONS.map((m) => [m.name, m.sql]))('%s matches its migration file', (name, text) => {
    expect(text).toBe(readFileSync(path.resolve(__dirname, '../db/migrations', name), 'utf8'));
  });
  it('only ever creates or adds (never drops)', () => {
    for (const m of CERTIFIED_MIGRATIONS) {
      for (const s of statements(m.sql)) {
        expect(s).toMatch(/^(CREATE (UNIQUE )?(TABLE|INDEX) IF NOT EXISTS|ALTER TABLE \w+ ADD COLUMN IF NOT EXISTS)/);
      }
    }
  });
});

describe('catalog discovery', () => {
  it.each([
    [{ registryType: 'npm', identifier: '@modelcontextprotocol/server-github' }, '@modelcontextprotocol/server-github'],
    [{ registryType: 'pypi', identifier: 'Mcp_Server_Fetch' }, 'pypi:mcp-server-fetch'],
    [{ registryType: 'oci', identifier: 'docker.io/mcp/fetch:1.2' }, 'docker:mcp/fetch'],
    [{ registryType: 'oci', identifier: 'mcp/time@sha256:abc' }, 'docker:mcp/time'],
    [{ registryType: 'oci', identifier: 'ghcr.io/acme/server:1' }, null],
    [{ registryType: 'nuget', identifier: 'Acme.Mcp' }, null],
  ])('%j → %s', (p, id) => {
    expect(idFromRegistryPackage(p)).toBe(id);
  });
});

describe('the list reads registry versions from the database', () => {
  it('joins the nightly-recorded version instead of calling registries', () => {
    const q = new PgDialect().sqlToQuery(recentScoresQueries({ limit: 50, offset: 0, withRegistry: true }).list).sql;
    expect(q).toMatch(/certified_watch w WHERE w\.package_name = newest\.package_name\) AS registry_latest/);
    const plain = new PgDialect().sqlToQuery(recentScoresQueries({ limit: 50, offset: 0 }).list).sql;
    expect(plain).not.toMatch(/certified_watch/);
  });
});

describe('the nightly endpoint', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    vi.doUnmock('@/lib/certified-nightly');
  });
  async function call(headers: Record<string, string>, secret?: string) {
    if (secret) vi.stubEnv('CRON_SECRET', secret);
    else vi.stubEnv('CRON_SECRET', '');
    const runNightly = vi.fn(async () => ({ ran: true, ms: 1 }));
    vi.doMock('@/lib/certified-nightly', () => ({ runNightly }));
    const { GET } = await import('@/app/api/v1/cron/certified-rescan/route');
    const { NextRequest } = await import('next/server');
    const res = await GET(new NextRequest('https://x.test/api/v1/cron/certified-rescan', { headers }));
    return { status: res.status, runNightly };
  }
  it('runs for Vercel Cron when no secret is configured', async () => {
    expect((await call({ 'user-agent': 'vercel-cron/1.0' })).status).toBe(200);
  });
  it('refuses anyone else when no secret is configured', async () => {
    const r = await call({ 'user-agent': 'curl/8' });
    expect(r.status).toBe(401);
    expect(r.runNightly).not.toHaveBeenCalled();
  });
  it('requires the secret once one is configured, even from Vercel Cron', async () => {
    expect((await call({ 'user-agent': 'vercel-cron/1.0' }, 's3cret')).status).toBe(401);
    expect((await call({ authorization: 'Bearer s3cret' }, 's3cret')).status).toBe(200);
  });
});
