import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { packageFromEntry } from '../../src/growth/package-id.js';
import {
  buildDamageMap,
  capabilitiesOfServerKind,
  capabilitiesOfTool,
  headline,
  readToolList,
  recordToolList,
} from '../../src/growth/damage-map.js';
import { concerns, gradeBelow, lookupCertified, type CertifiedResult } from '../../src/growth/certified-check.js';
import { COMMENT_MARKER, renderCiComment, repoServers } from '../../src/growth/ci-check.js';
import { loadBrandMarks, renderWeeklyReport } from '../../src/growth/weekly-report.js';
import { tip } from '../../src/growth/tips.js';
import { cloudFetch, cloudLink, isTrustedBase, reportStage } from '../../src/growth/cloud.js';
import { readLocalActivity } from '../../src/growth/local-activity.js';
import { describeShadow, type ShadowStatus } from '../../src/growth/shadow.js';
import { HistoryDatabase } from '../../src/database/history-db.js';

let home: string;
beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'growth-'));
});
afterEach(() => fs.rmSync(home, { recursive: true, force: true }));

const scored = (over: Partial<CertifiedResult> = {}): CertifiedResult => ({
  query: 'x', id: 'x', status: 'scored', score: 82, grade: 'B', scoredVersion: '1.0.0', latestVersion: '1.0.0', outdated: false,
  pinnedVersion: null, pinnedBehind: false, cves: { total: 0, critical: 0, high: 0 }, liveProbe: 'ok', criticalLiveFindings: [],
  computedAt: '2026-12-01T00:00:00Z', url: '/certified/x', ...over,
});

describe('packageFromEntry', () => {
  it('reads npm, PyPI and Docker Hub servers the way agents launch them', () => {
    expect(packageFromEntry({ command: 'npx', args: ['-y', '@modelcontextprotocol/server-filesystem@2026.1.14', '/tmp'] })).toEqual({ id: '@modelcontextprotocol/server-filesystem', version: '2026.1.14' });
    expect(packageFromEntry({ command: 'npx', args: ['mcp-remote@latest', 'https://x'] })).toEqual({ id: 'mcp-remote', version: null });
    expect(packageFromEntry({ command: 'C:\\Program Files\\nodejs\\npx.cmd', args: ['-y', 'srv'] })).toEqual({ id: 'srv', version: null });
    expect(packageFromEntry({ command: 'pnpm', args: ['dlx', '@playwright/mcp'] })).toEqual({ id: '@playwright/mcp', version: null });
    expect(packageFromEntry({ command: 'uvx', args: ['mcp-server-fetch'] })).toEqual({ id: 'pypi:mcp-server-fetch', version: null });
    expect(packageFromEntry({ command: 'uvx', args: ['--from', 'Mcp_Server.Git==1.2', 'mcp-server-git'] })).toEqual({ id: 'pypi:mcp-server-git', version: '1.2' });
    expect(packageFromEntry({ command: 'uv', args: ['tool', 'run', 'mcp-x'] })).toEqual({ id: 'pypi:mcp-x', version: null });
    expect(packageFromEntry({ command: 'docker', args: ['run', '-i', '--rm', '-e', 'TOKEN', 'mcp/fetch:1.0'] })).toEqual({ id: 'docker:mcp/fetch', version: '1.0' });
    expect(packageFromEntry({ command: 'docker', args: ['run', '-i', '--rm', 'postgres'] })).toEqual({ id: 'docker:library/postgres', version: null });
  });
  it('returns null for what is not published', () => {
    expect(packageFromEntry({ command: 'node', args: ['/home/me/server.js'] })).toBeNull();
    expect(packageFromEntry({ command: 'docker', args: ['run', 'ghcr.io/org/img'] })).toBeNull();
    expect(packageFromEntry({ url: 'https://x' })).toBeNull();
    expect(packageFromEntry(null)).toBeNull();
  });
});

describe('damage map', () => {
  it('classifies tools by what they can do, and reads are not writes', () => {
    expect(capabilitiesOfTool('delete_repository')).toContain('destroy');
    expect(capabilitiesOfTool('create_payout')).toContain('move_money');
    expect(capabilitiesOfTool('send_email')).toContain('send_external');
    expect(capabilitiesOfTool('execute_command')).toContain('run_code');
    expect(capabilitiesOfTool('add_collaborator')).toContain('change_access');
    expect(capabilitiesOfTool('read_file')).toEqual([]);
    expect(capabilitiesOfTool('list_payments')).not.toContain('move_money');
    expect(capabilitiesOfServerKind('stripe', null)).toContain('move_money');
    expect(capabilitiesOfServerKind('docs', '@modelcontextprotocol/server-filesystem')).toContain('destroy');
  });

  it('prefers tools seen by the proxy, and says the worst case in one line', () => {
    recordToolList('github', [{ name: 'delete_repository', description: 'Delete a repo' }, { name: 'get_issue' }], home);
    expect(readToolList('github', home)).toHaveLength(2);
    const map = buildDamageMap([
      { name: 'github', agent: 'Cursor', packageId: null, tools: readToolList('github', home) },
      { name: 'stripe', agent: 'Claude Desktop', packageId: '@stripe/mcp', tools: null },
      { name: 'notes', agent: 'Cursor', packageId: null, tools: null },
    ]);
    expect(map.servers.find((s) => s.server === 'github')).toMatchObject({ source: 'tools', capabilities: { destroy: ['delete_repository'] } });
    expect(map.servers.find((s) => s.server === 'stripe')!.source).toBe('kind');
    expect(map.servers.find((s) => s.server === 'notes')!.source).toBe('unknown');
    expect(headline(map)).toBe('Your agents can move money and delete or wipe data through 2 servers, with no limit on how much.');
  });

  it('does not rewrite the cache when the tool list is unchanged', () => {
    recordToolList('s', [{ name: 'a' }], home);
    const file = path.join(home, '.mastyf-ai', 'tool-cache', 's.json');
    const before = fs.statSync(file).mtimeMs;
    fs.utimesSync(file, new Date(0), new Date(0));
    recordToolList('s', [{ name: 'a' }], home);
    expect(fs.statSync(file).mtimeMs).toBe(0);
    expect(before).toBeGreaterThan(0);
  });
});

describe('Certified results', () => {
  it('lists concerns most serious first', () => {
    expect(concerns(scored({ cves: { total: 2, critical: 1, high: 1 }, grade: 'D', pinnedBehind: true }))).toEqual(['critical-cve', 'low-grade', 'high-cve', 'outdated-pin']);
    expect(concerns(scored())).toEqual([]);
    expect(concerns(undefined)).toEqual([]);
  });
  it('compares grades', () => {
    expect(gradeBelow('D', 'C')).toBe(true);
    expect(gradeBelow('A+', 'A')).toBe(false);
    expect(gradeBelow(null, 'C')).toBe(false);
  });
  it('looks servers up in one request without a key', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fake = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      const body = JSON.parse(String(init.body)) as { packages: Array<{ id: string }> };
      return new Response(JSON.stringify({ results: body.packages.map((p) => scored({ query: p.id, id: p.id })) }), { status: 200 });
    }) as unknown as typeof fetch;
    const link = { baseUrl: 'https://www.mastyf.ai', key: 'mk_secret', instanceId: null, offline: false };
    const r = await lookupCertified(link, [{ id: 'a', version: null }, { id: 'pypi:b', version: '1' }, { id: 'a', version: null }], fake);
    expect(r.ok && r.results.size).toBe(2);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe('https://www.mastyf.ai/api/v1/certified/lookup');
    expect((calls[0]!.init.headers as Record<string, string>).authorization).toBeUndefined();
  });
});

describe('cloud link', () => {
  it('sends the key only to mastyf.ai or localhost', async () => {
    expect(isTrustedBase('https://www.mastyf.ai')).toBe(true);
    expect(isTrustedBase('http://127.0.0.1:3000')).toBe(true);
    expect(isTrustedBase('https://evil.example')).toBe(false);
    expect(isTrustedBase('http://www.mastyf.ai')).toBe(false);
    const r = await cloudFetch({ baseUrl: 'https://evil.example', key: 'mk', instanceId: null, offline: false }, '/x', { auth: true });
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining('refusing') });
  });
  it('sends nothing when offline, and funnel stages only when linked and uploads are on', async () => {
    expect(await cloudFetch({ baseUrl: 'https://www.mastyf.ai', key: null, instanceId: null, offline: true }, '/x')).toMatchObject({ ok: false });
    let sent = 0;
    const fake = (async () => {
      sent++;
      return new Response('{"ok":true}', { status: 200 });
    }) as unknown as typeof fetch;
    expect(await reportStage('connected', { env: {}, home, fetchImpl: fake })).toBe(false);
    fs.mkdirSync(path.join(home, '.mastyf-ai'), { recursive: true });
    fs.writeFileSync(path.join(home, '.mastyf-ai', 'connect.json'), JSON.stringify({ key: 'mk_k', instanceId: 'i-1', agents: [] }));
    expect(cloudLink({}, home)).toMatchObject({ key: 'mk_k', instanceId: 'i-1' });
    expect(await reportStage('connected', { env: { MASTYF_AI_ACTIVITY_UPLOAD: 'false' }, home, fetchImpl: fake })).toBe(false);
    expect(await reportStage('connected', { env: { MASTYF_AI_FUNNEL: 'false' }, home, fetchImpl: fake })).toBe(false);
    expect(await reportStage('connected', { env: {}, home, fetchImpl: fake })).toBe(true);
    expect(sent).toBe(1);
  });
});

describe('tips', () => {
  it('shows a tip once a week, never in CI or with MASTYF_NO_TIPS', () => {
    const lines: string[] = [];
    const write = (l: string) => lines.push(l);
    const t0 = new Date('2026-12-01T00:00:00Z');
    expect(tip('a', 'Hello', { home, now: t0, write, force: true, env: {} })).toBe(true);
    expect(tip('a', 'Hello', { home, now: new Date('2026-12-05T00:00:00Z'), write, force: true, env: {} })).toBe(false);
    expect(tip('a', 'Hello', { home, now: new Date('2026-12-09T00:00:00Z'), write, force: true, env: {} })).toBe(true);
    expect(tip('b', 'x', { home, write, force: true, env: { MASTYF_NO_TIPS: '1' } })).toBe(false);
    expect(tip('b', 'x', { home, write, force: true, env: { CI: 'true' } })).toBe(false);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('MASTYF_NO_TIPS=1');
  });
});

describe('pull request check', () => {
  const files: Record<string, string> = {
    '.mcp.json': JSON.stringify({ mcpServers: { files: { command: 'npx', args: ['-y', '@modelcontextprotocol/server-filesystem'] }, pay: { command: 'npx', args: ['@stripe/mcp@0.1.0'] } } }),
  };
  const base: Record<string, string> = {
    '.mcp.json': JSON.stringify({ mcpServers: { files: { command: 'npx', args: ['-y', '@modelcontextprotocol/server-filesystem'] }, old: { command: 'uvx', args: ['gone'] } } }),
  };
  const servers = () =>
    repoServers({ root: '/repo', files: ['.mcp.json'], readFile: (f) => files[f] ?? null, readBase: (f) => base[f] ?? null });

  it('marks added, unchanged and removed servers against the base', () => {
    const s = servers();
    expect(s.map((x) => [x.name, x.change])).toEqual([['files', 'unchanged'], ['pay', 'added'], ['old', 'removed']]);
    expect(s.find((x) => x.name === 'pay')!.reach).toContain('move_money');
  });

  it('writes one marked comment, and fails only on what the change brings in', () => {
    const results = new Map([
      ['@modelcontextprotocol/server-filesystem@', scored({ grade: 'D', cves: { total: 1, critical: 1, high: 0 } })],
      ['@stripe/mcp@0.1.0', scored({ grade: 'A', pinnedVersion: '0.1.0', pinnedBehind: true, latestVersion: '0.2.0' })],
    ]);
    const out = renderCiComment(servers(), results, { site: 'https://www.mastyf.ai', failOnCritical: true, failUnder: 'C' });
    expect(out.markdown.startsWith(COMMENT_MARKER)).toBe(true);
    expect(out.markdown).toContain('adds or edits **1** MCP server');
    expect(out.markdown).toContain('move money');
    expect(out.markdown).toContain('Removed: `old`');
    expect(out.failures).toEqual([]); // the D-grade, critical server was already there
    const added = renderCiComment(servers(), new Map([['@stripe/mcp@0.1.0', scored({ grade: 'D', cves: { total: 1, critical: 1, high: 0 } })]]), {
      site: 'https://www.mastyf.ai', failOnCritical: true, failUnder: 'C',
    });
    expect(added.failures).toHaveLength(2);
  });
});

describe('weekly report and local history', () => {
  it('reads the proxy history read-only and renders a page with the paid sections locked', async () => {
    const dbPath = path.join(home, 'history.db');
    const db = new HistoryDatabase(dbPath);
    const rec = { serverName: 'github', toolName: 'delete_repository', requestTokens: 1, responseTokens: 1, totalTokens: 2, durationMs: 5, timestamp: new Date().toISOString() };
    await db.addCallRecord(rec);
    await db.addCallRecord({ ...rec, toolName: 'get_issue' });
    await db.addCallRecord({ ...rec, blocked: true, blockRule: 'no-delete' });
    db.close();
    const activity = readLocalActivity({ dbPath });
    expect(activity).toMatchObject({ available: true, total: 3, blocked: 1, allowed: 2, servers: ['github'] });
    expect(activity.blockRules).toEqual([{ rule: 'no-delete', count: 1 }]);

    const html = renderWeeklyReport({
      generatedAt: new Date(),
      version: '4.1.14',
      hostname: 'laptop<script>',
      activity,
      servers: [],
      certified: null,
      certifiedError: null,
      damage: buildDamageMap([{ name: 'github', agent: 'Cursor', packageId: null, calledTools: ['delete_repository'] }]),
      shadow: null,
      shadowNote: 'Link this machine first.',
      site: 'https://www.mastyf.ai',
      logo: loadBrandMarks(),
    });
    expect(html).toContain('<title>Mastyf weekly report</title>');
    expect(html).toMatch(/<img src="data:image\/png;base64,[A-Za-z0-9+/=]{1000,}" width="44" height="48" alt="Mastyf">/);
    expect(html).toContain('media="(prefers-color-scheme: dark)"');
    expect(html).not.toContain('laptop<script>');
    expect(html).toContain('delete or wipe data');
    for (const s of ['Damage ceilings', 'Consequence prediction', 'Signed audit trail', 'What Protocol X would have stopped']) {
      expect(html).toContain(s);
    }
    expect(html.match(/Not included/g)).toHaveLength(4);
    expect(html).toContain('2 allowed calls were not judged');
  });

  it('reports no history when there is no database', () => {
    expect(readLocalActivity({ dbPath: path.join(home, 'none.db') }).available).toBe(false);
  });
});

describe('shadow status lines', () => {
  it('says what Protocol X would have stopped and the allowance', () => {
    const s: ShadowStatus = {
      enabled: true, model: 'available', plan: 'free', month: '2026-12', cap: 500, used: 42, windowDays: 7, judged: 40,
      wouldBlock: [{ eventId: 'e', occurredAt: '2026-12-05T10:00:00Z', agent: 'Cursor', server: 'github', tool: 'delete_repo', snippet: null, confidence: 0.93 }],
      wouldBlockTotal: 1, pending: 3, detailsUrl: 'https://www.mastyf.ai/dashboard/activity#shadow',
    };
    const lines = describeShadow(s);
    expect(lines[0]).toBe('Last 7 days: Protocol X judged 40 calls your rules allowed and would have stopped 1. 3 not judged yet.');
    expect(lines.join('\n')).toContain('delete_repo on github (Cursor)');
    expect(lines.join('\n')).toContain('42 of 500');
    expect(describeShadow({ ...s, enabled: false })[0]).toContain('mastyf-ai shadow on');
  });
});
