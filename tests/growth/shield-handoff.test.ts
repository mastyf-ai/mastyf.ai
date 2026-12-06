/**
 * The CLI and the Shield app on one machine: the shared marker, Shield taking over the CLI's
 * servers (through the real Shield module), and the CLI leaving the machine alone afterwards.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { connect, disconnect } from '../../src/connect/connect.js';
import {
  detectShield,
  engineMismatch,
  originalFromShieldEntry,
  readHandoff,
  requestHandoff,
  unwrapEntry,
  wrappedBy,
} from '../../src/growth/shield-link.js';
import { installedServers } from '../../src/growth/inventory.js';

const require = createRequire(import.meta.url);
const shieldDiscovery = require('../../apps/mastyf-shield-desktop/agent-auto-discovery.cjs');
const shieldHandoff = require('../../apps/mastyf-shield-desktop/cli-handoff.cjs');

let home: string;
let root: string;
const NODE = '/usr/local/bin/node';
const stdio = (cmd: string, ...args: string[]) => ({ command: cmd, args });
const read = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8'));

function write(rel: string, value: unknown): string {
  const file = path.join(home, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2));
  return file;
}

beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'handoff '));
  root = path.join(home, 'pkg');
  for (const f of ['dist/cli.js', 'default-policy.yaml', 'scripts/mastyf-ai-proxy.sh', 'scripts/mastyf-ai-proxy.ps1']) {
    fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
    fs.writeFileSync(path.join(root, f), 'x');
  }
});
afterEach(() => fs.rmSync(home, { recursive: true, force: true }));

describe('wrappedBy', () => {
  it('reads the shared marker first', () => {
    expect(wrappedBy({ command: 'x', env: { MASTYF_WRAPPED_BY: 'cli' } })).toBe('cli');
    expect(wrappedBy({ command: 'x', env: { MASTYF_WRAPPED_BY: 'shield' } })).toBe('shield');
  });
  it('recognises entries written before the marker existed', () => {
    expect(wrappedBy({ command: 'node', args: ['/p/dist/cli.js', 'proxy', '--config', '/c.json', '--policy', '/p.yaml'] })).toBe('cli');
    expect(wrappedBy({ command: 'mastyf', args: ['proxy', '--policy', '/p.yaml', '--', 'npx', '-y', 'srv'] })).toBe('shield');
    expect(wrappedBy({ command: 'mastyf', args: ['proxy'], _mastyf: { managed: true } })).toBe('shield');
    expect(wrappedBy(stdio('npx', '-y', 'srv'))).toBeNull();
    expect(wrappedBy({ command: 'tool', args: ['proxy', '--port', '1'] })).toBeNull();
  });
  it('agrees with the Shield app on every shape', () => {
    const shapes = [
      { command: 'x', env: { MASTYF_WRAPPED_BY: 'cli' } },
      { command: 'mastyf', args: ['proxy', '--policy', 'p', '--', 'a'] },
      { command: 'node', args: ['cli.js', 'proxy', '--config', 'c', '--policy', 'p'] },
      { command: 'mastyf', args: ['proxy'], _mastyf: { managed: true, by: 'cli' } },
      stdio('uvx', 'thing'),
    ];
    for (const s of shapes) expect(shieldDiscovery.wrappedBy(s)).toBe(wrappedBy(s));
  });
  it('unwraps a Shield entry to the original, without the marker', () => {
    const entry = shieldDiscovery.shieldEntry({ command: 'npx', args: ['-y', 'srv'], env: { TOKEN: 't' } }, '/p.yaml');
    expect(entry.env.MASTYF_WRAPPED_BY).toBe('shield');
    expect(originalFromShieldEntry(entry)).toEqual({ command: 'npx', args: ['-y', 'srv'], env: { TOKEN: 't' } });
  });
});

describe('the CLI marks what it wraps', () => {
  it('writes MASTYF_WRAPPED_BY=cli and unwraps back to the original', () => {
    const cursor = write('.cursor/mcp.json', { mcpServers: { files: stdio('npx', '-y', '@modelcontextprotocol/server-filesystem', '/tmp') } });
    connect({ home, projectRoot: root, nodeCommand: NODE });
    const entry = read(cursor).mcpServers.files;
    expect(entry.env.MASTYF_WRAPPED_BY).toBe('cli');
    expect(wrappedBy(entry)).toBe('cli');
    expect(unwrapEntry(entry)).toMatchObject(stdio('npx', '-y', '@modelcontextprotocol/server-filesystem', '/tmp'));
    const [s] = installedServers(home);
    expect(s).toMatchObject({ name: 'files', wrappedBy: 'cli', pkg: { id: '@modelcontextprotocol/server-filesystem', version: null } });
  });

  it('reports servers Shield fronts as protected by Shield, and does not wrap them again', () => {
    const shieldOwned = shieldDiscovery.shieldEntry(stdio('uvx', 'mcp-server-fetch'), '/p.yaml');
    const cursor = write('.cursor/mcp.json', { mcpServers: { fetch: shieldOwned, direct: stdio('npx', 'srv') } });
    const res = connect({ home, projectRoot: root, nodeCommand: NODE });
    expect(res.viaShield).toEqual([{ id: 'cursor', server: 'fetch' }]);
    expect(res.notProtected).toEqual([]);
    expect(read(cursor).mcpServers.fetch).toEqual(shieldOwned);
    expect(wrappedBy(read(cursor).mcpServers.direct)).toBe('cli');
  });
});

describe('Shield takes over the CLI', () => {
  it('rewraps the CLI servers as Shield servers from the recorded originals and records the handoff', () => {
    const cursor = write('.cursor/mcp.json', { mcpServers: { files: stdio('npx', '-y', 'srv-a'), web: { url: 'https://x.example/mcp' } } });
    const claude = write('.claude.json', { mcpServers: { db: stdio('uvx', 'mcp-db', '--ro') } });
    connect({ home, projectRoot: root, nodeCommand: NODE, key: 'mk_key' });
    expect(shieldDiscovery.findCliWrapped({ home, clients: [] }).map((w: { name: string }) => w.name).sort()).toEqual(['db', 'files']);

    const res = shieldDiscovery.adoptCliServers({ home, policyPath: '/shield/policy.yaml', clients: [] });
    expect(res.adopted.map((a: { name: string }) => a.name).sort()).toEqual(['db', 'files']);
    expect(res.key).toBe('mk_key');

    const files = read(cursor).mcpServers.files;
    expect(wrappedBy(files)).toBe('shield');
    expect(files.args).toEqual(['proxy', '--policy', '/shield/policy.yaml', '--', 'npx', '-y', 'srv-a']);
    expect(read(cursor).mcpServers.web).toEqual({ url: 'https://x.example/mcp' });
    expect(originalFromShieldEntry(read(claude).mcpServers.db)).toEqual(stdio('uvx', 'mcp-db', '--ro'));

    const state = read(path.join(home, '.mastyf-ai', 'connect.json'));
    expect(state.key).toBe('mk_key');
    expect(state.agents).toEqual([]);
    expect(readHandoff(home)).toMatchObject({ app: 'shield', servers: expect.arrayContaining(['db', 'files']) });
    expect(fs.readdirSync(path.join(home, '.cursor')).some((f) => f.startsWith('mcp.json.bak.'))).toBe(true);
  });

  it('afterwards the CLI leaves agents alone, and disconnect keeps the key', () => {
    write('.cursor/mcp.json', { mcpServers: { files: stdio('npx', 'srv-a') } });
    connect({ home, projectRoot: root, nodeCommand: NODE, key: 'mk_key' });
    shieldDiscovery.adoptCliServers({ home, policyPath: '/p.yaml', clients: [] });
    write('.cursor/mcp.json', { ...read(path.join(home, '.cursor/mcp.json')), mcpServers: { ...read(path.join(home, '.cursor/mcp.json')).mcpServers, added: stdio('npx', 'srv-b') } });

    const again = connect({ home, projectRoot: root, nodeCommand: NODE });
    expect(again.handedOff).toBe(true);
    expect(read(path.join(home, '.cursor/mcp.json')).mcpServers.added).toEqual(stdio('npx', 'srv-b'));
    disconnect({ home });
    expect(read(path.join(home, '.mastyf-ai', 'connect.json')).key).toBe('mk_key');
  });

  it('falls back to the per-server config when connect.json has no record', () => {
    const cfg = path.join(home, 'cfg', 'one.json');
    fs.mkdirSync(path.dirname(cfg), { recursive: true });
    fs.writeFileSync(cfg, JSON.stringify({ mcpServers: { one: stdio('npx', 'srv-one') } }));
    const cursor = write('.cursor/mcp.json', {
      mcpServers: { one: { command: NODE, args: ['/pkg/dist/cli.js', 'proxy', '--config', cfg, '--policy', '/p.yaml'] } },
    });
    const clients = shieldDiscovery.clientsFor(home);
    const res = shieldDiscovery.adoptCliServers({ home, policyPath: '/p.yaml', clients });
    expect(res.adopted).toEqual([{ configPath: cursor, name: 'one' }]);
    expect(originalFromShieldEntry(read(cursor).mcpServers.one)).toEqual(stdio('npx', 'srv-one'));
  });
});

describe('Shield app presence and the handoff flow', () => {
  it('announces itself, and the CLI sees it running', () => {
    shieldHandoff.writePresence({ home, version: '0.6.3', engineVersion: '4.1.14', pid: process.pid });
    const seen = detectShield({ home, exists: () => false });
    expect(seen).toMatchObject({ installed: true, running: true, version: '0.6.3', engineVersion: '4.1.14' });
    shieldHandoff.clearPresence({ home, pid: process.pid + 1 });
    expect(fs.existsSync(shieldHandoff.presenceFile(home))).toBe(true);
    shieldHandoff.clearPresence({ home, pid: process.pid });
    expect(detectShield({ home, exists: () => false }).installed).toBe(false);
  });

  it('flags an engine version gap', () => {
    expect(engineMismatch('4.1.14', '4.1.2')).toBe(false);
    expect(engineMismatch('4.2.0', '4.1.9')).toBe(true);
    expect(engineMismatch('4.2.0', null)).toBe(false);
  });

  it('moves at once when asked from the CLI, without a question, and copies the history', async () => {
    write('.cursor/mcp.json', { mcpServers: { files: stdio('npx', 'srv-a') } });
    connect({ home, projectRoot: root, nodeCommand: NODE });
    fs.writeFileSync(path.join(home, '.mastyf-ai', 'history.db'), 'db');
    requestHandoff(home, '4.1.14');
    const userData = path.join(home, 'userData');
    let asked = false;
    const result = await shieldHandoff.runHandoff({
      home,
      userData,
      policyPath: '/p.yaml',
      shieldHistoryDb: path.join(userData, 'mastyf-ai-home', 'history.db'),
      clients: [],
      ask: async () => {
        asked = true;
        return 'move';
      },
    });
    expect(asked).toBe(false);
    expect(result.action).toBe('moved');
    expect(result.history).toMatchObject({ imported: true });
    expect(fs.readFileSync(path.join(userData, 'mastyf-ai-home', 'history.db'), 'utf8')).toBe('db');
    expect(fs.existsSync(shieldHandoff.requestFile(home))).toBe(false);
  });

  it('asks otherwise, and after "not now" waits 14 days before asking again', async () => {
    write('.cursor/mcp.json', { mcpServers: { files: stdio('npx', 'srv-a') } });
    connect({ home, projectRoot: root, nodeCommand: NODE });
    const userData = path.join(home, 'userData');
    let asks = 0;
    const base = { home, userData, policyPath: '/p.yaml', clients: [], ask: async () => (asks++, 'later') };
    const t0 = new Date('2026-12-01T00:00:00Z');
    expect((await shieldHandoff.runHandoff({ ...base, now: t0 })).action).toBe('declined');
    expect((await shieldHandoff.runHandoff({ ...base, now: new Date('2026-12-10T00:00:00Z') })).action).toBe('skipped');
    expect((await shieldHandoff.runHandoff({ ...base, now: new Date('2026-12-16T00:00:00Z') })).action).toBe('declined');
    expect(asks).toBe(2);
    expect(wrappedBy(read(path.join(home, '.cursor/mcp.json')).mcpServers.files)).toBe('cli');
  });

  it('never overwrites history Shield already has', () => {
    fs.mkdirSync(path.join(home, '.mastyf-ai'), { recursive: true });
    fs.writeFileSync(path.join(home, '.mastyf-ai', 'history.db'), 'cli');
    const target = path.join(home, 'shield', 'history.db');
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, 'shield');
    expect(shieldHandoff.importCliHistory({ home, shieldHistoryDb: target })).toMatchObject({ imported: false, reason: 'shield-has-history' });
    expect(fs.readFileSync(target, 'utf8')).toBe('shield');
  });
});
