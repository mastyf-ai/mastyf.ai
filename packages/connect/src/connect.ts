/** Points each agent's local MCP servers at the proxy, and undoes it. */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { extractServers, isToml, readAgentConfig, setServers, toCodexEntry, writeAgentConfig } from '../../../src/connect/agent-config';
import { findAgents, KNOWN_AGENTS } from '../../../src/connect/agents';
import { readHandoff, WRAPPED_BY_ENV, wrappedBy } from '../../../src/growth/shield-link';
import { baseDir, nodeDir, programPath, readJson, writePrivate } from './store';

type Entry = Record<string, unknown>;

interface Connected {
  id: string;
  name: string;
  configPath: string;
  originals: Record<string, Entry>;
  /** A copy of the file from before the first change, used when nothing else has touched the file since. */
  backup?: string;
  wrappedSha?: string;
}
export interface State {
  agents: Connected[];
  customConfigs: string[];
}

/** One server's launch details, kept out of the agent's file. */
export interface ServerFile {
  agent: string;
  mcpServers: Record<string, { command: string; args?: string[]; env?: Record<string, string> }>;
}

export interface Report {
  connected: { agent: string; servers: string[] }[];
  /** Servers left as they were, and why. */
  left: { agent: string; server: string; why: string }[];
  failed: { agent: string; why: string }[];
}

const statePath = (home: string) => path.join(baseDir(home), 'state.json');
const sha = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');
const fileSafe = (s: string) => s.replace(/[^a-zA-Z0-9_-]/g, '_');
const serverFile = (home: string, agentId: string, name: string) => path.join(baseDir(home), 'servers', `${fileSafe(agentId)}-${fileSafe(name)}-${sha(name).slice(0, 8)}.json`);

export function readState(home: string): State {
  const s = readJson<Partial<State>>(statePath(home));
  return { agents: s?.agents ?? [], customConfigs: s?.customConfigs ?? [] };
}

export function isOurs(home: string, entry: Entry | undefined): boolean {
  return Array.isArray(entry?.args) && entry.args[0] === programPath(home) && entry.args[1] === 'proxy';
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

function whyNot(entry: Entry): string | null {
  const by = wrappedBy(entry);
  if (by) return by === 'shield' ? 'already behind Mastyf Shield' : 'already behind Mastyf';
  if (typeof entry.command !== 'string' || !entry.command) return 'reached by URL, which this version cannot sit in front of';
  // The agent fills these in itself; in our own file they would stay as written.
  if (/\$\{[^}]+\}/.test(JSON.stringify([entry.command, entry.args, entry.env]))) return 'uses variables only the agent can fill in';
  return null;
}

export interface ConnectOptions {
  home: string;
  /** This program's own file, copied somewhere durable because npx empties its cache. */
  program: string;
  node?: string;
  /** Give agents a copy of Node that outlives this one. */
  keepNode?: boolean;
  customConfigs?: string[];
  /** Agent ids to touch; all when empty. */
  only?: string[];
  dryRun?: boolean;
}

function keepNode(home: string): string {
  const kept = path.join(nodeDir(home), `node-${process.version}${path.extname(process.execPath)}`);
  if (!fs.existsSync(kept)) {
    fs.mkdirSync(nodeDir(home), { recursive: true, mode: 0o700 });
    const draft = `${kept}.${process.pid}.tmp`;
    fs.copyFileSync(process.execPath, draft);
    fs.chmodSync(draft, 0o755);
    fs.renameSync(draft, kept);
  }
  return kept;
}

export function connect(o: ConnectOptions): Report {
  const report: Report = { connected: [], left: [], failed: [] };
  if (readHandoff(o.home)) throw new Error("Mastyf Shield looks after this machine's agents. Turn on Foresight-L inside Shield instead.");
  const unknown = (o.only ?? []).filter((id) => !KNOWN_AGENTS.some((a) => a.id === id));
  if (unknown.length) throw new Error(`unknown agent: ${unknown.join(', ')}. Known: ${KNOWN_AGENTS.map((a) => a.id).join(', ')}`);

  const state = readState(o.home);
  const named: string[] = [];
  for (const file of (o.customConfigs ?? []).map((f) => path.resolve(f))) {
    try {
      if (!['.json', '.toml'].includes(path.extname(file).toLowerCase())) throw new Error('must be a .json or .toml file');
      const raw = readAgentConfig(file);
      if (!raw.mcpServers && !raw.servers) throw new Error('has no "mcpServers", "servers" or [mcp_servers] in it');
      named.push(file);
    } catch (err) {
      report.failed.push({ agent: file, why: (err as NodeJS.ErrnoException).code === 'ENOENT' ? 'file not found' : message(err) });
    }
  }
  state.customConfigs = [...new Set([...state.customConfigs, ...named])];

  if (!o.dryRun) {
    writePrivate(statePath(o.home), state);
    if (path.resolve(o.program) !== path.resolve(programPath(o.home))) fs.copyFileSync(o.program, programPath(o.home));
  }

  for (const { agent, configPath } of findAgents(o.home, state.customConfigs)) {
    if (o.only?.length && !o.only.includes(agent.id) && !named.includes(configPath)) continue;
    let undo = () => {};
    try {
      const raw = readAgentConfig(configPath);
      for (const project of Object.values((raw.projects ?? {}) as Record<string, { mcpServers?: object } | null>)) {
        for (const server of Object.keys(project?.mcpServers ?? {})) report.left.push({ agent: agent.name, server, why: 'set for one project only' });
      }
      if (!raw.mcpServers && !raw.servers) continue;
      const servers = extractServers(raw);
      const todo: string[] = [];
      for (const [server, entry] of Object.entries(servers)) {
        if (!entry || typeof entry !== 'object' || isOurs(o.home, entry)) continue;
        const why = whyNot(entry);
        if (why) report.left.push({ agent: agent.name, server, why });
        else todo.push(server);
      }
      if (!todo.length) continue;
      if (o.dryRun) {
        report.connected.push({ agent: agent.name, servers: todo });
        continue;
      }

      const node = o.node ?? (o.keepNode ? keepNode(o.home) : process.execPath);
      const before = fs.readFileSync(configPath);
      let record = state.agents.find((a) => a.configPath === configPath);
      const previous = structuredClone(state.agents);
      undo = () => {
        state.agents = previous;
        writePrivate(statePath(o.home), state);
      };
      if (!record) {
        record = { id: agent.id, name: agent.name, configPath, originals: {}, backup: path.join(baseDir(o.home), 'backups', `${agent.id}${path.extname(configPath)}`) };
        fs.mkdirSync(path.dirname(record.backup!), { recursive: true, mode: 0o700 });
        fs.writeFileSync(record.backup!, before, { mode: 0o600 });
        state.agents.push(record);
      } else record.backup = undefined; // connected again later: the first copy is no longer the whole story
      for (const name of todo) {
        const original = structuredClone(servers[name]!);
        record.originals[name] = original;
        const { command, args, env, transport: _t, type: _y, ...agentSettings } = original;
        const file = serverFile(o.home, agent.id, name);
        writePrivate(file, { agent: agent.id, mcpServers: { [name]: { command, args, env } } });
        const entry: Entry = {
          ...agentSettings, // cwd, disabled, autoApprove...: the agent reads these for itself
          type: 'stdio',
          command: node,
          args: [programPath(o.home), 'proxy', '--config', file],
          env: { [WRAPPED_BY_ENV]: 'cli' }, // tells Shield and the Mastyf CLI that this server is taken
        };
        servers[name] = isToml(configPath) ? toCodexEntry(entry) : entry;
      }
      // Saved before the agent's file changes, so a crash part-way can still be undone.
      writePrivate(statePath(o.home), state);
      setServers(raw, servers);
      writeAgentConfig(configPath, raw, todo);
      record.wrappedSha = record.backup ? sha(fs.readFileSync(configPath)) : undefined;
      writePrivate(statePath(o.home), state);
      report.connected.push({ agent: agent.name, servers: todo });
    } catch (err) {
      undo();
      report.failed.push({ agent: agent.name, why: message(err) });
    }
  }
  return report;
}

/** Puts every agent's file back. Keeps what is needed to try again when a file can't be read or written. */
export function disconnect(home: string): { restored: Report['connected']; failed: Report['failed'] } {
  const state = readState(home);
  const restored: Report['connected'] = [];
  const failed: Report['failed'] = [];
  const unfinished: Connected[] = [];
  for (const a of state.agents) {
    try {
      if (!fs.existsSync(a.configPath)) continue; // the agent was removed
      if (a.backup && a.wrappedSha && fs.existsSync(a.backup) && sha(fs.readFileSync(a.configPath)) === a.wrappedSha) {
        fs.writeFileSync(a.configPath, fs.readFileSync(a.backup));
        restored.push({ agent: a.name, servers: Object.keys(a.originals) });
        continue;
      }
      const raw = readAgentConfig(a.configPath);
      const servers = extractServers(raw);
      // Servers the user has since changed or removed are theirs to keep.
      const ours = Object.keys(a.originals).filter((name) => isOurs(home, servers[name]));
      for (const name of ours) servers[name] = a.originals[name]!;
      if (ours.length) {
        setServers(raw, servers);
        writeAgentConfig(a.configPath, raw, ours);
        restored.push({ agent: a.name, servers: ours });
      }
    } catch (err) {
      failed.push({ agent: a.name, why: message(err) });
      unfinished.push(a);
    }
  }
  if (unfinished.length) writePrivate(statePath(home), { ...state, agents: unfinished });
  else {
    fs.rmSync(baseDir(home), { recursive: true, force: true });
    try {
      fs.rmSync(nodeDir(home), { recursive: true, force: true });
    } catch {
      /* Windows keeps it while an agent still runs it; it is only a copy of Node */
    }
  }
  return { restored, failed };
}
