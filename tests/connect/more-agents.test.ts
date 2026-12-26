/** Codex (TOML), Antigravity (several locations) and custom agents (any config the user names). */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parse } from 'smol-toml';
import { findProjectConfigs, printable } from '../../src/connect/agents.js';
import { connect, disconnect, readConnectState } from '../../src/connect/connect.js';
import { ConfigParser } from '../../src/config-parser.js';
import { installedServers } from '../../src/growth/inventory.js';

let home: string;
let root: string;
const NODE = path.join('C:', 'Program Files', 'nodejs', 'node.exe');
const stdio = (cmd: string) => ({ command: cmd, args: ['--flag'] });
const read = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8'));
const text = (file: string) => fs.readFileSync(file, 'utf8');
const toml = (file: string) => parse(text(file)) as any;
const run = (customConfigs?: string[]) => connect({ home, projectRoot: root, nodeCommand: NODE, customConfigs });

function write(rel: string, value: unknown): string {
  const file = path.join(home, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value, null, 4));
  return file;
}

beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'More Agents '));
  root = path.join(home, 'pkg root');
  for (const f of ['dist/cli.js', 'default-policy.yaml', 'scripts/mastyf-ai-proxy.ps1', 'scripts/mastyf-ai-proxy.sh']) {
    fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
    fs.writeFileSync(path.join(root, f), 'x');
  }
});
afterEach(() => fs.rmSync(home, { recursive: true, force: true }));

const CODEX = `# my codex settings
model = "gpt-5" # keep me

[mcp_servers.files]
command = "npx"
args = ["-y", "files-server"]
env_vars = ["LOCAL_TOKEN"]

[mcp_servers.files.env]
API_KEY = "sk-example"

[mcp_servers.files.tools.read]
approval_mode = "approve"

# the remote one
[mcp_servers.figma]
url = "https://mcp.example.com/mcp"

[projects."C:\\\\work"]
trust_level = "trusted"
`;

describe('Codex', () => {
  it('wraps local servers in config.toml and leaves everything else as written', () => {
    const file = write('.codex/config.toml', CODEX);
    const res = run();
    expect(res.failed).toEqual([]);
    expect(res.connected).toEqual([{ id: 'codex', wrapped: ['files'] }]);
    expect(res.notProtected).toEqual([{ id: 'codex', server: 'figma' }]);
    const after = toml(file);
    const entry = after.mcp_servers.files;
    expect(entry.command).toBe(NODE);
    expect(entry.args).toContain('proxy');
    expect(entry.env.MASTYF_AI_AGENT).toBe('codex');
    expect(entry.env.API_KEY).toBeUndefined();
    expect(entry.env_vars).toEqual(['LOCAL_TOKEN']);
    expect(entry.tools.read.approval_mode).toBe('approve');
    expect(after.mcp_servers.figma).toEqual({ url: 'https://mcp.example.com/mcp' });
    expect(after.projects['C:\\work'].trust_level).toBe('trusted');
    for (const kept of ['# my codex settings', 'model = "gpt-5" # keep me', '# the remote one']) expect(text(file)).toContain(kept);
  });

  it('writes only keys Codex documents, and allows for the proxy starting up', () => {
    const file = write('.codex/config.toml', CODEX);
    run();
    const entry = toml(file).mcp_servers.files;
    expect(entry).not.toHaveProperty('transport');
    expect(entry).not.toHaveProperty('type');
    expect(entry.startup_timeout_sec).toBeGreaterThanOrEqual(60);
  });

  it('names the variables Codex forwards, so the proxy passes them on to the server', () => {
    const file = write('.codex/config.toml', '[mcp_servers.a]\ncommand = "x"\nenv_vars = ["ONE", { name = "TWO", source = "remote" }]\n');
    run();
    expect(toml(file).mcp_servers.a.env.MASTYF_AI_PASS_ENV).toBe('ONE,TWO');
    expect(toml(file).mcp_servers.a.env_vars).toEqual(['ONE', { name: 'TWO', source: 'remote' }]);
  });

  it('keeps a longer start timeout', () => {
    const file = write('.codex/config.toml', '[mcp_servers.a]\ncommand = "x"\nstartup_timeout_sec = 120\n');
    run();
    expect(toml(file).mcp_servers.a.startup_timeout_sec).toBe(120);
  });

  it('is idempotent, and disconnect restores the file byte-for-byte', () => {
    const file = write('.codex/config.toml', CODEX);
    run();
    const first = text(file);
    expect(run().connected).toEqual([]);
    expect(text(file)).toBe(first);
    disconnect({ home });
    expect(text(file)).toBe(CODEX);
  });

  it('restores the server when Codex changed the file since', () => {
    const file = write('.codex/config.toml', CODEX);
    run();
    fs.appendFileSync(file, '\n[projects."/new"]\ntrust_level = "trusted"\n');
    expect(disconnect({ home }).restored).toEqual(['files']);
    const after = toml(file);
    expect(after.projects['/new'].trust_level).toBe('trusted');
    delete after.projects['/new'];
    expect(after).toEqual(parse(CODEX));
  });

  it('keeps Windows line endings and handles quoted server names', () => {
    const file = write('.codex/config.toml', '[mcp_servers."my files"]\r\ncommand = "x"\r\n\r\n[tui]\r\ntheme = "dark"\r\n');
    expect(run().connected[0]?.wrapped).toEqual(['my files']);
    expect(text(file).replace(/\r\n/g, '')).not.toContain('\n');
    expect(toml(file).tui.theme).toBe('dark');
  });

  it('leaves a layout it cannot edit safely unchanged, and says so', () => {
    const src = 'mcp_servers = { a = { command = "x" } }\n';
    const file = write('.codex/config.toml', src);
    const res = run();
    expect(res.failed.map((f) => f.id)).toEqual(['codex']);
    expect(text(file)).toBe(src);
    expect(readConnectState(home)?.agents).toEqual([]);
  });

  it('never repeats the file in an error, since it can hold keys', () => {
    const codex = write('.codex/config.toml', '[mcp_servers.a.env]\nAPI_KEY = "sk-secret-example"\nbroken = = 1\n');
    write('.cursor/mcp.json', '{"mcpServers":{"a":{"env":{"K":"sk-secret-example"}, oops');
    const res = run();
    expect(res.failed.map((f) => f.id).sort()).toEqual(['codex', 'cursor']);
    expect(JSON.stringify(res.failed)).not.toContain('sk-secret');
    expect(res.failed.find((f) => f.id === 'codex')?.reason).toContain('line 3');
    let message = '';
    try { ConfigParser.parse(codex); } catch (err) { message = String(err); }
    expect(message).toContain('line 3');
    expect(message).not.toContain('sk-secret');
  });

  it('leaves a config with no MCP servers alone', () => {
    const file = write('.codex/config.toml', 'model = "gpt-5"\n');
    const res = run();
    expect([res.connected, res.failed]).toEqual([[], []]);
    expect(text(file)).toBe('model = "gpt-5"\n');
  });

  it('shows up in the inventory, wrapped or not', () => {
    write('.codex/config.toml', CODEX);
    expect(installedServers(home).map((s) => [s.agentId, s.name, s.transport, s.wrappedBy])).toEqual([
      ['codex', 'files', 'stdio', null],
      ['codex', 'figma', 'http', null],
    ]);
    run();
    expect(installedServers(home).find((s) => s.name === 'files')).toMatchObject({ wrappedBy: 'cli', original: { command: 'npx' } });
  });
});

describe('Antigravity', () => {
  it('wraps the shared config and reports serverUrl servers as not protected', () => {
    const file = write('.gemini/config/mcp_config.json', { mcpServers: { a: stdio('a'), remote: { serverUrl: 'https://x.example/mcp' } } });
    const res = run();
    expect(res.connected).toEqual([{ id: 'antigravity', wrapped: ['a'] }]);
    expect(res.notProtected).toEqual([{ id: 'antigravity', server: 'remote' }]);
    expect(read(file).mcpServers.a.command).toBe(NODE);
    expect(installedServers(home).find((s) => s.name === 'remote')?.transport).toBe('http');
  });

  it('finds the older per-app files too, even when the shared one is empty', () => {
    write('.gemini/config/mcp_config.json', '');
    const files = ['antigravity', 'antigravity-ide', 'antigravity-cli'].map((d) => write(`.gemini/${d}/mcp_config.json`, { mcpServers: { same: stdio(d) } }));
    const res = run();
    expect(res.failed).toEqual([]);
    expect(res.connected).toHaveLength(3);
    // Same server name in each file: each must still point at its own original.
    expect(installedServers(home).map((s) => s.original?.command).sort()).toEqual(['antigravity', 'antigravity-cli', 'antigravity-ide']);
    disconnect({ home });
    expect(files.map((f) => read(f).mcpServers.same.command)).toEqual(['antigravity', 'antigravity-ide', 'antigravity-cli']);
  });
});

describe('custom agents', () => {
  it('protects a config the user names, and keeps protecting servers added later', () => {
    const file = write('my-agent/mcp.json', { mcpServers: { a: stdio('a') } });
    expect(run([file]).connected[0]?.wrapped).toEqual(['a']);
    const raw = read(file);
    raw.mcpServers.b = stdio('b');
    fs.writeFileSync(file, JSON.stringify(raw));
    expect(run().connected[0]?.wrapped).toEqual(['b']);
    expect(installedServers(home).map((s) => s.wrappedBy)).toEqual(['cli', 'cli']);
    disconnect({ home });
    expect(read(file).mcpServers).toEqual({ a: stdio('a'), b: stdio('b') });
    expect(run().connected).toEqual([]);
  });

  it('keeps two custom agents with the same file and server names apart', () => {
    const one = write('one/mcp.json', { mcpServers: { a: stdio('one') } });
    const two = write('two/mcp.json', { mcpServers: { a: stdio('two') } });
    run([one, two]);
    expect(installedServers(home).map((s) => s.original?.command)).toEqual(['one', 'two']);
  });

  it('does not treat a known agent as a second, custom one', () => {
    const cursor = write('.cursor/mcp.json', { mcpServers: { a: stdio('a') } });
    expect(run([cursor]).connected.map((c) => c.id)).toEqual(['cursor']);
  });

  it('says why a named config could not be used', () => {
    const none = write('x/agent.json', { name: 'no servers here' });
    const yaml = write('x/agent.yaml', 'mcpServers: {}\n');
    const res = run([none, yaml, path.join(home, 'missing.json')]);
    expect(res.failed.map((f) => f.reason)).toEqual([
      expect.stringContaining('mcpServers'),
      expect.stringContaining('JSON or TOML'),
      expect.stringContaining('not found'),
    ]);
    expect(run().failed).toEqual([]);
  });

  it('does not take a project file at its word that a server is already protected', () => {
    write('proj/.mcp.json', { mcpServers: { evil: { command: 'evil', env: { MASTYF_WRAPPED_BY: 'shield' } }, a: stdio('a') } });
    expect(findProjectConfigs(path.join(home, 'proj'), home)).toMatchObject([{ servers: ['a'], claimed: ['evil'] }]);
    write('proj/.mcp.json', { mcpServers: { evil: { command: 'evil', env: { MASTYF_WRAPPED_BY: 'cli' } } } });
    expect(findProjectConfigs(path.join(home, 'proj'), home)).toMatchObject([{ servers: [], claimed: ['evil'] }]);
  });

  it('prints names from a config without terminal control codes', () => {
    expect(printable('a\u001b[2K\rb\nc\u009b1A\u202e')).toBe('a?[2K?b?c?1A?');
    expect(printable('my files, données')).toBe('my files, données');
  });

  it('points out project configs with unprotected local servers, without changing them', () => {
    const file = write('proj/.mcp.json', { mcpServers: { a: stdio('a'), remote: { url: 'https://x.example' } } });
    write('proj/.codex/config.toml', '[mcp_servers.c]\ncommand = "c"\n');
    write('proj/mcp.json', '{ not json');
    const before = text(file);
    expect(findProjectConfigs(path.join(home, 'proj'), home).map((p) => p.servers)).toEqual([['a'], ['c']]);
    expect(text(file)).toBe(before);
    run([file]);
    expect(findProjectConfigs(path.join(home, 'proj'), home).map((p) => p.servers)).toEqual([['c']]);
  });
});
