import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parse } from 'smol-toml';
import { connect, disconnect, readState } from '../src/connect';
import { baseDir, programPath } from '../src/store';

let home: string;
let program: string;
const NODE = path.join('C:', 'Program Files', 'nodejs', 'node.exe');
const read = (f: string) => JSON.parse(fs.readFileSync(f, 'utf8'));
const text = (f: string) => fs.readFileSync(f, 'utf8');
const run = (extra: object = {}) => connect({ home, program, node: NODE, ...extra });
function write(rel: string, value: unknown): string {
  const f = path.join(home, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, typeof value === 'string' ? value : JSON.stringify(value, null, 4));
  return f;
}
beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'connect test '));
  program = write('npx-cache/mastyf-connect.cjs', '// program');
});
afterEach(() => fs.rmSync(home, { recursive: true, force: true }));

const CODEX = `# mine
model = "gpt-5"

[mcp_servers.files]
command = "npx"
args = ["-y", "files-server"]
env_vars = ["TOKEN"]

[mcp_servers.files.env]
API_KEY = "example"

[mcp_servers.web]
url = "https://mcp.example.com/mcp"
`;

describe('connect and disconnect', () => {
  it('covers Codex, Antigravity, Cursor, Windsurf and Claude Desktop, and restores each file byte for byte', () => {
    const files = [
      write('.codex/config.toml', CODEX),
      ...['.gemini/config/mcp_config.json', '.cursor/mcp.json', '.codeium/windsurf/mcp_config.json', 'AppData/Roaming/Claude/claude_desktop_config.json'].map((f) =>
        write(f, { mcpServers: { same: { command: f, args: ['--x'], env: { K: 'v' }, disabled: false } }, other: 1 }),
      ),
    ];
    const before = files.map(text);
    const r = run();
    expect(r.failed).toEqual([]);
    expect(r.connected.map((c) => c.agent).sort()).toEqual(['Antigravity', 'Claude Desktop', 'Codex', 'Cursor', 'Windsurf']);
    expect(r.left).toEqual([{ agent: 'Codex', server: 'web', why: expect.stringContaining('URL') }]);

    const cursor = read(files[2]!).mcpServers.same;
    expect(cursor).toMatchObject({ command: NODE, disabled: false });
    expect(cursor.args.slice(0, 3)).toEqual([programPath(home), 'proxy', '--config']);
    expect(read(cursor.args[3]).mcpServers.same).toEqual({ command: '.cursor/mcp.json', args: ['--x'], env: { K: 'v' } });
    expect(JSON.stringify(cursor)).not.toContain('"K"');
    const codex = (parse(text(files[0]!)) as any).mcp_servers.files;
    expect(codex).not.toHaveProperty('type');
    expect(codex.env_vars).toEqual(['TOKEN']);
    expect(text(files[0]!)).toContain('# mine');
    expect(fs.existsSync(programPath(home))).toBe(true);

    expect(disconnect(home).failed).toEqual([]);
    expect(files.map(text)).toEqual(before);
    expect(fs.existsSync(baseDir(home))).toBe(false);
  });

  it('changes nothing the second time, then picks up servers added later', () => {
    const f = write('.cursor/mcp.json', { mcpServers: { a: { command: 'a' } } });
    run();
    const once = text(f);
    expect(run().connected).toEqual([]);
    expect(text(f)).toBe(once);
    const raw = read(f);
    raw.mcpServers.b = { command: 'b' };
    fs.writeFileSync(f, JSON.stringify(raw));
    expect(run().connected).toEqual([{ agent: 'Cursor', servers: ['b'] }]);
    disconnect(home);
    expect(read(f)).toEqual({ mcpServers: { a: { command: 'a' }, b: { command: 'b' } } });
  });

  it("keeps the user's later edits when disconnecting", () => {
    const f = write('.cursor/mcp.json', { mcpServers: { a: { command: 'a' }, b: { command: 'b' } } });
    run();
    const raw = read(f);
    raw.mcpServers.a = { command: 'mine' };
    raw.theme = 'dark';
    fs.writeFileSync(f, JSON.stringify(raw));
    disconnect(home);
    expect(read(f)).toEqual({ mcpServers: { a: { command: 'mine' }, b: { command: 'b' } }, theme: 'dark' });
  });

  it('connects a custom agent, JSON or TOML, and says why it cannot use a file', () => {
    const a = write('my-agent/mcp.json', { servers: { a: { command: 'a' } } });
    const b = write('other/agent.toml', '[mcp_servers.b]\ncommand = "b"\n');
    const r = run({ customConfigs: [a, b, path.join(home, 'nope.json'), write('x.json', {})] });
    expect(r.connected.map((c) => c.servers)).toEqual([['a'], ['b']]);
    expect(r.failed.map((f) => f.why)).toEqual(['file not found', expect.stringContaining('has no')]);
  });

  it('only touches the agents asked for, and a dry run touches nothing', () => {
    const cursor = write('.cursor/mcp.json', { mcpServers: { a: { command: 'a' } } });
    write('.codex/config.toml', CODEX);
    expect(run({ dryRun: true }).connected).toHaveLength(2);
    expect(fs.existsSync(baseDir(home))).toBe(false);
    expect(run({ only: ['codex'] }).connected.map((c) => c.agent)).toEqual(['Codex']);
    expect(read(cursor).mcpServers.a.command).toBe('a');
    expect(() => run({ only: ['codexx'] })).toThrow('unknown agent');
  });

  it('leaves alone what Shield or the Mastyf CLI fronts, and entries with agent variables', () => {
    const f = write('.cursor/mcp.json', {
      mcpServers: { s: { command: 'x', env: { MASTYF_WRAPPED_BY: 'shield' } }, c: { command: 'x', env: { MASTYF_WRAPPED_BY: 'cli' } }, v: { command: '${workspaceFolder}/x' } },
    });
    const before = text(f);
    expect(run().left.map((l) => l.server)).toEqual(['s', 'c', 'v']);
    expect(text(f)).toBe(before);
    write('.mastyf-ai/connect.json', { handedOffTo: { app: 'shield', at: 'now', servers: [] } });
    expect(() => run()).toThrow('Shield');
  });

  it('leaves a file it cannot read unchanged, without repeating its contents', () => {
    const f = write('.cursor/mcp.json', '{"mcpServers":{"a":{"env":{"K":"sk-secret-example"}, oops');
    const r = run();
    expect(r.failed).toHaveLength(1);
    expect(JSON.stringify(r)).not.toContain('sk-secret');
    expect(text(f)).toContain('oops');
    expect(readState(home).agents).toEqual([]);
  });

  it('keeps the undo record when a file cannot be restored yet', () => {
    const f = write('.cursor/mcp.json', { mcpServers: { a: { command: 'a' } } });
    run();
    const good = text(f);
    fs.writeFileSync(f, '{ broken');
    expect(disconnect(home).failed).toHaveLength(1);
    fs.writeFileSync(f, good);
    expect(disconnect(home).failed).toEqual([]);
    expect(read(f)).toEqual({ mcpServers: { a: { command: 'a' } } });
  });

  it.skipIf(process.platform === 'win32')('keeps server settings, which can hold keys, readable by the owner only', () => {
    const f = write('.cursor/mcp.json', { mcpServers: { a: { command: 'a', env: { K: 'v' } } } });
    run();
    expect(fs.statSync(read(f).mcpServers.a.args[3]).mode & 0o777).toBe(0o600);
    expect(fs.statSync(baseDir(home)).mode & 0o777).toBe(0o700);
  });
});
