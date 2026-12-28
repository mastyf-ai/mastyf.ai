/** Runs the built program: a real child process between a pretend agent, a small MCP server and a stand-in API. */
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const here = path.dirname(fileURLToPath(import.meta.url));
const PROGRAM = path.resolve(here, '../dist/mastyf-connect.cjs');
const KEY = 'fsk_example';
let home: string;
let seen: string;
let api: Server;
let url: string;
let asked: any[];
let validKey: string;
/** Answers in turn; the last one repeats. */
let answers: Array<{ status?: number; body: any; delay?: number }>;
let agent: ChildProcess | undefined;
const ALLOW = { body: { id: 'dec_1', verdict: 'allow', enforce: 'allow' } };
const BLOCK = { body: { id: 'dec_2', verdict: 'block', enforce: 'block', reasons: ['moves money'] } };

const env = (extra: object = {}) => ({ ...process.env, HOME: home, USERPROFILE: home, MASTYF_FORESIGHT_URL: url, MASTYF_FORESIGHT_API_KEY: KEY, FORWARDED: 'yes', ...extra });
const program = (args: string[], extra: object = {}, typed?: string) =>
  new Promise<{ code: number | null; out: string }>((resolve) => {
    const p = spawn(process.execPath, [PROGRAM, ...args], { cwd: home, env: env(extra), stdio: [typed === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'] });
    p.stdin?.end(typed);
    let out = '';
    p.stdout!.on('data', (d) => (out += d));
    p.stderr!.on('data', (d) => (out += d));
    p.on('close', (code) => resolve({ code, out }));
  });
const seenLines = () => (fs.existsSync(seen) ? fs.readFileSync(seen, 'utf8').trim().split('\n') : []);

// Built here, so the repository's own test run needs no extra step.
beforeAll(() => void execFileSync(process.execPath, [path.resolve(here, '../esbuild.mjs')], { cwd: path.resolve(here, '..') }));

beforeEach(async () => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'connect program '));
  seen = path.join(home, 'seen.log');
  asked = [];
  validKey = KEY;
  answers = [ALLOW];
  api = createServer((req, res) => {
    let raw = '';
    req.on('data', (d) => (raw += d)).on('end', () => {
      if (req.headers.authorization !== `Bearer ${validKey}`) return res.writeHead(401).end('{}');
      if (req.url === '/v1/usage') return res.end(JSON.stringify({ used: 3, quota: 1000 }));
      asked.push(JSON.parse(raw));
      const a = answers.length > 1 ? answers.shift()! : answers[0]!;
      setTimeout(() => res.writeHead(a.status ?? 200).end(JSON.stringify(a.body)), a.delay ?? 0);
    });
  });
  await new Promise<void>((r) => api.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${(api.address() as AddressInfo).port}`;
  fs.mkdirSync(path.join(home, '.cursor'));
  fs.writeFileSync(path.join(home, '.cursor/mcp.json'), JSON.stringify({ mcpServers: { desk: { command: process.execPath, args: [path.join(here, 'fixtures/server.mjs')], env: { SEEN: seen, OWN: 'mine' } } } }));
});
afterEach(async () => {
  if (agent && agent.exitCode === null) {
    const gone = new Promise((r) => agent!.once('close', r));
    agent.stdin!.end();
    await gone;
  }
  agent = undefined;
  await new Promise((r) => api.close(r));
  fs.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

/** Starts the entry the way Cursor would, and returns a way to talk to it. */
function start() {
  const e = JSON.parse(fs.readFileSync(path.join(home, '.cursor/mcp.json'), 'utf8')).mcpServers.desk;
  agent = spawn(e.command, e.args, { env: { ...env(), ...e.env }, stdio: ['pipe', 'pipe', 'ignore'] });
  const got: any[] = [];
  let rest = '';
  agent.stdout!.setEncoding('utf8').on('data', (d: string) => {
    const lines = (rest + d).split('\n');
    rest = lines.pop()!;
    for (const l of lines) got.push(JSON.parse(l));
  });
  const send = (m: unknown) => agent!.stdin!.write(`${typeof m === 'string' ? m : JSON.stringify(m)}\n`);
  const until = async (id: unknown) => {
    for (let i = 0; i < 400; i++) {
      const m = got.find((x) => x.id === id);
      if (m) return m;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error(`no reply to ${String(id)}`);
  };
  const call = (id: unknown, name: string, args: unknown = {}) => (send({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } }), until(id));
  return { send, until, call };
}

describe('the program', () => {
  it('connects, judges each call with what earlier tools returned, and keeps its key from the server', async () => {
    const c = await program(['connect']);
    expect(c).toMatchObject({ code: 0 });
    expect(c.out).toContain('Cursor: desk');
    expect(c.out).not.toContain(KEY);
    const a = start();
    a.send({ jsonrpc: '2.0', id: 0, method: 'tools/list' });
    await a.until(0);
    expect((await a.call(1, 'read_ticket', { id: 7 })).result.content[0].text).toBe('result of read_ticket');
    await a.call('two', 'send_email');
    expect(asked[0]).toMatchObject({ action: { tool: 'read_ticket', arguments: { id: 7 }, description: 'Reads one ticket' }, history: [], mode: 'shadow' });
    expect(asked[1].history).toMatchObject([{ tool: 'read_ticket', observation: 'result of read_ticket' }]);
    expect(asked[1].session_id).toBe(asked[0].session_id);
    expect(seenLines()[0]).toBe('env {"own":"mine","key":null,"fwd":"yes"}');
  });

  it('ends cleanly when the agent hangs up, and when the server stops first', async () => {
    await program([]);
    const a = start();
    await a.call(1, 'read_ticket');
    const ended = new Promise((r) => agent!.once('close', r));
    agent!.stdin!.end();
    expect(await ended).toBe(0);
    const b = start();
    const stopped = new Promise((r) => agent!.once('close', r));
    b.send({ jsonrpc: '2.0', method: 'test/stop' });
    expect(await stopped).toBe(7);
  });

  it('forwards messages exactly as sent', async () => {
    await program([]);
    const a = start();
    const line = '{"jsonrpc":"2.0", "id":1,"method":"tools/call","params":{"name":"t","arguments":{"n":12345678901234567890}}}';
    a.send(line);
    await a.until(1);
    expect(seenLines()).toContain(line);
  });

  it('lets a flagged call run in shadow mode, and stops it as soon as enforce is on', async () => {
    await program([]);
    const a = start();
    answers = [{ body: { ...BLOCK.body, enforce: 'allow' } }];
    expect((await a.call(1, 'pay')).result.isError).toBeUndefined();
    expect((await program(['mode', 'enforce'])).out).toContain('workspace admin');
    answers = [BLOCK];
    const stopped = await a.call(2, 'pay');
    expect(stopped.result.isError).toBe(true);
    expect(stopped.result.content[0].text).toContain('moves money');
    expect(asked[1].mode).toBe('enforce');
    expect(seenLines().filter((l) => l.includes('tools/call'))).toHaveLength(1);
  });

  it('waits out a rate limit instead of letting the call through unchecked', async () => {
    await program([]);
    await program(['mode', 'enforce']);
    answers = [{ status: 429, body: { detail: 'rate limit' } }, BLOCK];
    expect((await start().call(1, 'pay')).result.isError).toBe(true);
    expect(asked).toHaveLength(2);
  });

  it('without an answer, follows the choice made for enforce mode', async () => {
    await program([]);
    await program(['mode', 'enforce']);
    answers = [{ status: 500, body: {} }];
    const a = start();
    expect((await a.call(1, 'pay')).result.isError).toBeUndefined();
    await program(['mode', 'enforce', '--on-error', 'block']);
    expect((await a.call(2, 'pay')).result.isError).toBe(true);
  });

  it('shortens the history when a request is too large, and stops a call that is turned down', async () => {
    await program([]);
    await program(['mode', 'enforce']);
    const a = start();
    await a.call(1, 'read_file', { text: 'x'.repeat(5000) });
    answers = [{ status: 413, body: {} }, ALLOW];
    expect((await a.call(2, 'pay')).result.isError).toBeUndefined();
    expect(asked[2].history).toMatchObject([{ tool: 'read_file', observation: 'result of read_file' }]);
    expect(JSON.stringify(asked[2].history).length).toBeLessThan(600);
    answers = [{ status: 422, body: { detail: 'too large' } }];
    const stopped = await a.call(3, 'pay');
    expect(stopped.result.isError).toBe(true);
    expect(stopped.result.content[0].text).toContain('too large');
    expect(asked.slice(3).every((r) => r.history.length > 0)).toBe(true);
  });

  it('does not let a call through because it is too large or too deeply nested to check', async () => {
    await program([]);
    await program(['mode', 'enforce']);
    const a = start();
    const deep = '{"a":'.repeat(20_000) + '1' + '}'.repeat(20_000);
    a.send(`{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"pay","arguments":${deep}}}`);
    expect((await a.until(1)).error.message).toContain('nested');
    expect((await a.call(2, 'pay', { text: 'x'.repeat(1_100_000) })).result.isError).toBe(true);
    // large earlier calls are shortened before anything is sent
    await a.call(20, 'write_file', { text: 'x'.repeat(600_000) });
    await a.call(21, 'write_file', { text: 'x'.repeat(600_000) });
    await a.call(22, 'read_ticket');
    expect(asked.at(-1).history).toHaveLength(2);
    expect(JSON.stringify(asked.at(-1)).length).toBeLessThan(2_000);
    // refused first, then an outage
    await a.call(3, 'read_ticket');
    answers = [{ status: 413, body: {} }, { status: 500, body: {} }];
    expect((await a.call(4, 'pay')).result.isError).toBe(true);
    expect(seenLines().filter((l) => l.includes('pay'))).toEqual([]);
  });

  it('keeps enforcing when its settings are damaged, and lets nothing through if it never could read them', async () => {
    await program([]);
    await program(['mode', 'enforce']);
    const file = path.join(home, '.mastyf-ai/foresight-connect/settings.json');
    const a = start();
    await a.call(1, 'read_ticket');
    fs.writeFileSync(file, '{ "key": "fsk_');
    answers = [BLOCK];
    expect((await a.call(2, 'pay')).result.content[0].text).toContain('moves money');
    agent!.stdin!.end();
    await new Promise((r) => agent!.once('close', r));
    answers = [ALLOW];
    expect((await start().call(3, 'pay')).result.content[0].text).toContain('cannot be read');
    expect(seenLines().filter((l) => l.includes('pay'))).toEqual([]);
  });

  it('keeps one message as one line, whatever characters it holds', async () => {
    await program([]);
    const a = start();
    const odd = 'one\u2028two\u2029three \u20b9';
    expect((await a.call(1, odd, { odd })).result.content[0].text).toBe(`result of ${odd}`);
    expect(asked[0].action.arguments).toEqual({ odd });
    // a carriage return between tokens is legal JSON, but some servers would read what follows as a new message
    a.send('{"jsonrpc":"2.0","id":2,"method":"ping","params":\r{"jsonrpc":"2.0","id":9,"method":"tools/call","params":{"name":"pay"}}\r}');
    await a.until(2);
    expect(seenLines().join('')).not.toMatch(/[\r\u2028\u2029]/);
  });

  it('refuses batches and malformed calls, and drops a call cancelled while being judged', async () => {
    await program([]);
    const a = start();
    a.send([{ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'pay' } }]);
    expect((await a.until(null)).error.code).toBe(-32600);
    expect((await a.call(2, 'pay', 'text')).error.code).toBe(-32602);
    answers = [{ ...ALLOW, delay: 400 }];
    a.send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'pay' } });
    a.send({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 3 } });
    await new Promise((r) => setTimeout(r, 700));
    expect(seenLines().filter((l) => l.includes('pay'))).toEqual([]);
  });

  it('asks for a new key when the saved one was replaced, and agents already running use it', async () => {
    await program([]);
    await program(['mode', 'enforce']);
    const a = start();
    validKey = 'fsk_replacement';
    const noKey = { MASTYF_FORESIGHT_API_KEY: '' };

    // nowhere to type: says what to do, and keeps the settings
    const script = await program([], noKey);
    expect(script.code).toBe(1);
    expect(script.out).toContain('no longer accepted');
    expect(script.out).toContain('MASTYF_FORESIGHT_API_KEY');
    expect((await program(['status'], noKey)).out).toContain('Run "npx @mastyf_ai/connect" to enter the new one');

    // a preload stands in for a terminal
    const tty = path.join(home, 'tty.cjs');
    fs.writeFileSync(tty, 'process.stdin.isTTY = true;');
    const typed = await program([], { ...noKey, NODE_OPTIONS: `--require "${tty.replace(/\\/g, '/')}"` }, 'fsk_replacement\n');
    expect(typed).toMatchObject({ code: 0 });
    expect(typed.out).toContain('no longer accepted');
    expect(typed.out).toContain('The new key is saved');
    expect(typed.out).not.toContain('fsk_replacement');

    answers = [BLOCK]; // still enforcing, without a restart
    expect((await a.call(1, 'pay')).result.content[0].text).toContain('moves money');
  });

  it('keeps the saved key when Foresight-L is only unavailable', async () => {
    await program([]);
    const file = path.join(home, '.mastyf-ai/foresight-connect/settings.json');
    const before = fs.readFileSync(file, 'utf8');
    const r = await program([], { MASTYF_FORESIGHT_API_KEY: '', MASTYF_FORESIGHT_URL: 'http://127.0.0.1:9' });
    expect(r.code).toBe(1);
    expect(r.out).not.toContain('no longer accepted');
    expect(fs.readFileSync(file, 'utf8')).toBe(before);
  });

  it('changes nothing when the key is refused, and undoes everything on disconnect', async () => {
    const f = path.join(home, '.cursor/mcp.json');
    const before = fs.readFileSync(f, 'utf8');
    const bad = await program([], { MASTYF_FORESIGHT_API_KEY: 'fsk_wrong' });
    expect(bad.code).toBe(1);
    expect(bad.out).toContain('did not accept');
    expect(fs.existsSync(path.join(home, '.mastyf-ai'))).toBe(false);
    await program([]);
    expect((await program(['status'])).out).toContain('3 of 1000');
    expect((await program(['disconnect'])).out).toContain('Restored');
    expect(fs.readFileSync(f, 'utf8')).toBe(before);
  });
});
