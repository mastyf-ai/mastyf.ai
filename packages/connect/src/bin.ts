/** The mastyf-connect program. */
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { parseArgs } from 'node:util';
import { findProjectConfigs, printable } from '../../../src/connect/agents';
import { connect, disconnect, readState, type Report, type ServerFile } from './connect';
import { startProxy } from './proxy';
import { apiUrl, readJson, readSettings, settingsNow, saveSettings, type Settings } from './store';

const HELP = `Puts Mastyf Foresight-L in front of the MCP servers of the AI agents on this machine.

  npx @mastyf_ai/connect                   connect every agent found (shadow mode: nothing is blocked)
  npx @mastyf_ai/connect --dry-run         show what would change, and change nothing
  npx @mastyf_ai/connect --only codex      connect some agents only (comma-separated)
  npx @mastyf_ai/connect --config <file>   also connect a custom agent's MCP config (.json or .toml)
  npx @mastyf_ai/connect status            what is connected, and this month's usage
  npx @mastyf_ai/connect mode enforce      stop calls Foresight-L blocks or holds (or: mode shadow)
      --on-error block                     with enforce: also stop calls it could not check (default: allow)
  npx @mastyf_ai/connect disconnect        put every agent back as it was

The key comes from MASTYF_FORESIGHT_API_KEY, or you are asked for it. Get one free at
https://www.mastyf.ai/dashboard/foresight/setup`;

const say = (line = '') => process.stdout.write(`${line}\n`);

async function askKey(): Promise<string> {
  if (!process.stdin.isTTY) throw new Error('set MASTYF_FORESIGHT_API_KEY to your Foresight-L key first');
  process.stdout.write('Foresight-L API key (fsk_...), typed text is hidden: ');
  const rl = createInterface({ input: process.stdin, output: new Writable({ write: (_c, _e, cb) => cb() }), terminal: true });
  const key = await new Promise<string>((resolve) => {
    rl.once('close', () => resolve(''));
    rl.question('', resolve);
  });
  rl.close();
  say();
  return key.trim();
}

class KeyRefused extends Error {}

type Usage = { plan?: string; used?: number; quota?: number };

async function usage(s: Pick<Settings, 'key' | 'url'>): Promise<Usage> {
  const res = await fetch(`${apiUrl(s.url)}/v1/usage`, { headers: { authorization: `Bearer ${s.key}` }, signal: AbortSignal.timeout(15_000) }).catch(() => {
    throw new Error('Foresight-L could not be reached. Check your connection and try again.');
  });
  if (res.status === 401 || res.status === 403) throw new (res.status === 401 ? KeyRefused : Error)('Foresight-L did not accept that key. Copy it again from the Setup & key page.');
  if (!res.ok) throw new Error(`Foresight-L answered ${res.status}. Try again in a minute.`);
  return (await res.json()) as Usage;
}

function printReport(r: Report, dryRun: boolean): void {
  for (const c of r.connected) say(`  ${dryRun ? 'Would connect' : 'Connected'}  ${printable(c.agent)}: ${c.servers.map(printable).join(', ')}`);
  for (const l of r.left) say(`  Not covered  ${printable(l.agent)}: ${printable(l.server)} (${l.why})`);
  for (const f of r.failed) say(`  Failed  ${printable(f.agent)}: ${printable(f.why)}`);
}

async function main(argv: string[]): Promise<number> {
  const { values: v, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      config: { type: 'string', multiple: true },
      only: { type: 'string' },
      'on-error': { type: 'string' },
      'dry-run': { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean' },
    },
  });
  const home = os.homedir();
  const [command = 'connect', arg] = positionals;
  if (v.help) return say(HELP), 0;
  if (v.version) return say(__VERSION__), 0;

  if (command === 'proxy') {
    const file = readJson<ServerFile>(v.config?.[0] ?? '');
    const [name, server] = Object.entries(file?.mcpServers ?? {})[0] ?? [];
    const log = (line: string) => process.stderr.write(`[mastyf-connect] ${printable(line)}\n`);
    if (!name || !server) return log('server settings not found; run "npx @mastyf_ai/connect" again'), 1;
    const env: NodeJS.ProcessEnv = { ...process.env, ...server.env };
    if (!server.env?.MASTYF_FORESIGHT_API_KEY) delete env.MASTYF_FORESIGHT_API_KEY; // not the server's business
    return startProxy({
      agent: file!.agent, server: name, command: server.command, args: server.args ?? [], env,
      settings: () => settingsNow(home), input: process.stdin, output: process.stdout, log,
    });
  }

  const saved = readSettings(home);
  if (command === 'connect') {
    const dryRun = Boolean(v['dry-run']);
    if (!dryRun) {
      const url = process.env.MASTYF_FORESIGHT_URL?.trim() || saved?.url;
      const given = process.env.MASTYF_FORESIGHT_API_KEY?.trim();
      let key = given || saved?.key || (await askKey());
      if (!key.startsWith('fsk_')) throw new Error('a Foresight-L key starts with fsk_');
      // Checked before anything on the machine changes.
      const replaced = await usage({ key, url }).then(
        () => false,
        (err) => {
          if (err instanceof KeyRefused && !given && saved) return true;
          throw err;
        },
      );
      if (replaced) {
        say('The key saved on this machine is no longer accepted. It was probably replaced on the Setup & key page.');
        key = await askKey();
        if (!key.startsWith('fsk_')) throw new Error('a Foresight-L key starts with fsk_');
        await usage({ key, url });
      }
      saveSettings(home, { mode: 'shadow', onError: 'allow', ...saved, key, url });
      if (saved && saved.key !== key) say('The new key is saved. Agents already connected use it from their next call.');
    }
    const only = v.only?.split(',').map((s) => s.trim()).filter(Boolean);
    const r = connect({ home, program: __filename, customConfigs: v.config, only, dryRun });
    printReport(r, dryRun);
    for (const p of findProjectConfigs(process.cwd(), home)) {
      const names = [...p.servers, ...p.claimed];
      say(`  Not covered  ${printable(path.relative(process.cwd(), p.configPath))}: ${names.map(printable).join(', ')} (project file, often shared through git)`);
    }
    if (dryRun) return say('\nNothing was changed.'), 0;
    if (r.connected.length) {
      say(`\nRestart ${r.connected.length === 1 ? 'that agent' : 'those agents'} to finish. Decisions appear at https://www.mastyf.ai/dashboard/foresight`);
      say(saved?.mode === 'enforce' ? 'Enforce mode is on.' : 'Shadow mode: calls are judged and recorded, and nothing is blocked.');
      say("An agent's built-in tools, such as its own shell, are not covered. Undo: npx @mastyf_ai/connect disconnect");
    } else if (!r.failed.length) say(readState(home).agents.length ? 'Nothing new to connect.' : 'No local MCP servers found to connect. For a custom agent, add --config <its MCP file>.');
    return r.failed.length ? 1 : 0;
  }

  if (command === 'status') {
    const { agents } = readState(home);
    if (!saved || !agents.length) return say('Not connected. Run: npx @mastyf_ai/connect'), 0;
    for (const a of agents) say(`  Connected  ${printable(a.name)}: ${Object.keys(a.originals).map(printable).join(', ')}`);
    say(`  Mode: ${saved.mode}${saved.mode === 'enforce' ? ` (calls it cannot check: ${saved.onError})` : ''}`);
    const u = await usage(saved).catch((err) => {
      if (err instanceof KeyRefused) throw new Error('the saved key is no longer accepted. Run "npx @mastyf_ai/connect" to enter the new one');
      throw err;
    });
    if (u.used !== undefined) say(`  Decisions this month: ${u.used}${u.quota ? ` of ${u.quota}` : ''}`);
    return 0;
  }

  if (command === 'mode') {
    if (!saved) throw new Error('not connected yet. Run: npx @mastyf_ai/connect');
    if (arg !== 'shadow' && arg !== 'enforce') throw new Error('choose "mode shadow" or "mode enforce"');
    const onError = v['on-error'] ?? saved.onError;
    if (onError !== 'allow' && onError !== 'block') throw new Error('--on-error must be allow or block');
    saveSettings(home, { ...saved, mode: arg, onError });
    say(arg === 'shadow' ? 'Shadow mode: nothing is blocked.' : `Enforce mode. Calls Foresight-L cannot check are ${onError === 'block' ? 'stopped' : 'let through'}.`);
    if (arg === 'enforce') say('A workspace admin must also switch enforcement on, or nothing is stopped: https://www.mastyf.ai/dashboard/foresight/shadow');
    return 0;
  }

  if (command === 'disconnect') {
    const r = disconnect(home);
    for (const a of r.restored) say(`  Restored  ${printable(a.agent)}: ${a.servers.map(printable).join(', ')}`);
    for (const f of r.failed) say(`  Failed  ${printable(f.agent)}: ${printable(f.why)}`);
    if (!r.failed.length) say(r.restored.length ? 'Restart those agents to finish. The key saved here was removed.' : 'Nothing was connected.');
    return r.failed.length ? 1 : 0;
  }
  throw new Error(`unknown command "${command}". See --help`);
}

/** Lets Node finish by itself: process.exit() while a connection is closing crashes Node on Windows. */
function finish(code: number): void {
  process.exitCode = code;
  process.stdin.destroy();
  setTimeout(() => process.exit(code), 3000).unref(); // only if something still holds it open
}

main(process.argv.slice(2)).then(finish, (err) => {
  process.stderr.write(`mastyf-connect: ${printable(err instanceof Error ? err.message : String(err))}\n`);
  finish(1);
});
