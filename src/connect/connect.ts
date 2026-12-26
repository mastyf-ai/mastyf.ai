/** One-step setup: route every agent's MCP servers through the proxy, and undo it cleanly. */
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { buildWrappedMcpServerEntry } from '../utils/windows-paths.js';
import { extractServers, managedConfigFileName, runWrap, sanitizeFileName, setServers } from '../wrap/client-wrap.js';
import { isToml, readAgentConfig, writeAgentConfig } from './agent-config.js';
import { findAgents } from './agents.js';
import { readHandoff, wrappedBy, type Handoff } from '../growth/shield-link.js';

type ServerMap = Record<string, Record<string, unknown>>;

interface ConnectedAgent {
  id: string;
  configPath: string;
  originals: ServerMap;
  /** The first backup and the file's hash right after wrapping: if unchanged, restore is exact. */
  backupPath?: string;
  wrappedSha?: string;
}

export interface ConnectState {
  instanceId: string;
  connectedAt: string;
  key?: string;
  agents: ConnectedAgent[];
  /** Configs of custom agents the user named; checked again on every connect until disconnect. */
  customConfigs?: string[];
  /** Set by the Shield app when it took these agents over; the CLI then leaves them alone. */
  handedOffTo?: Handoff;
}

export interface ConnectResult {
  connected: { id: string; wrapped: string[] }[];
  failed: { id: string; reason: string }[];
  /** Servers left direct: URL-based ones the stdio proxy can't front yet, and ones that only look wrapped. */
  notProtected: { id: string; server: string }[];
  /** Servers the Shield app fronts; left as they are. */
  viaShield: { id: string; server: string }[];
  /** Shield took this machine over: nothing was changed. */
  handedOff: boolean;
}

const mastyfDir = (home: string) => path.join(home, '.mastyf-ai');
const statePath = (home: string) => path.join(mastyfDir(home), 'connect.json');
const sha = (file: string) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');

export function readConnectState(home: string): ConnectState | null {
  try {
    return JSON.parse(fs.readFileSync(statePath(home), 'utf8')) as ConnectState;
  } catch {
    return null;
  }
}

function writeState(home: string, state: ConnectState): void {
  fs.mkdirSync(mastyfDir(home), { recursive: true, mode: 0o700 });
  fs.writeFileSync(statePath(home), JSON.stringify(state, null, 2) + '\n', { mode: 0o600 });
}

/** Why a config the user named can't be used, or null when it can. */
function customConfigProblem(file: string): string | null {
  if (!fs.existsSync(file)) return `${file} not found`;
  if (!isToml(file) && path.extname(file).toLowerCase() !== '.json') return `${file} must be JSON or TOML`;
  try {
    const raw = readAgentConfig(file);
    return raw.mcpServers || raw.servers ? null : `${file} has no "mcpServers", "servers" or [mcp_servers] in it`;
  } catch (err) {
    return `${file}: ${err instanceof Error ? err.message : String(err)}`;
  }
}

export function connect(opts: {
  home: string;
  projectRoot: string;
  nodeCommand: string;
  key?: string;
  /** MCP config files of agents Mastyf doesn't know. */
  customConfigs?: string[];
}): ConnectResult {
  const state: ConnectState = readConnectState(opts.home) ?? {
    instanceId: randomUUID(),
    connectedAt: new Date().toISOString(),
    agents: [],
  };
  if (opts.key) state.key = opts.key;
  const result: ConnectResult = { connected: [], failed: [], notProtected: [], viaShield: [], handedOff: false };
  if (readHandoff(opts.home)) {
    // Shield owns the agents now; a key given here is still saved for the cloud features.
    if (opts.key) writeState(opts.home, state);
    result.handedOff = true;
    return result;
  }

  for (const file of (opts.customConfigs ?? []).map((f) => path.resolve(f))) {
    const reason = customConfigProblem(file);
    if (reason) result.failed.push({ id: path.basename(file), reason });
    else state.customConfigs = [...new Set([...(state.customConfigs ?? []), file])];
  }
  if (opts.customConfigs?.length) writeState(opts.home, state); // findAgents reads them from there

  for (const { agent, configPath } of findAgents(opts.home)) {
    let entry: ConnectedAgent | undefined;
    let pending: string[] = [];
    try {
      // Strict JSON on purpose: rewriting a file with comments would destroy them.
      const raw = readAgentConfig(configPath);
      for (const project of Object.values((raw.projects ?? {}) as Record<string, { mcpServers?: object }>)) {
        for (const server of Object.keys(project?.mcpServers ?? {})) result.notProtected.push({ id: agent.id, server });
      }
      if (!raw.mcpServers && !raw.servers) continue;
      const before = structuredClone(extractServers(raw)) as ServerMap;

      entry = state.agents.find((a) => a.configPath === configPath);
      const isNew = !entry;
      if (!entry) {
        entry = { id: agent.id, configPath, originals: {} };
        state.agents.push(entry);
      }
      // On disk before the agent's file changes, so a crash part-way can still be undone.
      pending = Object.keys(before).filter((name) => !isOurEntry(before[name]) && !entry!.originals[name]);
      for (const name of pending) entry.originals[name] = before[name]!;
      writeState(opts.home, state);

      const wrap = runWrap({
        client: 'auto',
        configPath,
        projectRoot: opts.projectRoot,
        workspaceRoot: mastyfDir(opts.home),
        policyPath: path.join(opts.projectRoot, 'default-policy.yaml'),
        apply: true,
        nodeCommand: opts.nodeCommand,
        fileKey: agent.id,
      });

      for (const name of pending) if (!wrap.wrapped.includes(name)) delete entry.originals[name];
      for (const name of Object.keys(before)) {
        if (wrap.wrapped.includes(name) || isOurEntry(before[name]) || name === 'mastyf-ai') continue;
        if (wrappedBy(before[name]) === 'shield') result.viaShield.push({ id: agent.id, server: name });
        else result.notProtected.push({ id: agent.id, server: name });
      }
      if (wrap.wrapped.length > 0) {
        if (isNew) {
          entry.backupPath = wrap.backupPath;
          entry.wrappedSha = sha(configPath);
        } else {
          entry.wrappedSha = undefined; // wrapped again later, so the first backup is no longer the whole story
        }
        result.connected.push({ id: agent.id, wrapped: wrap.wrapped });
      }
      if (Object.keys(entry.originals).length === 0) state.agents = state.agents.filter((a) => a !== entry);
      writeState(opts.home, state);
    } catch (err) {
      if (entry) {
        for (const name of pending) delete entry.originals[name];
        if (Object.keys(entry.originals).length === 0) state.agents = state.agents.filter((a) => a !== entry);
      }
      result.failed.push({ id: agent.id, reason: err instanceof Error ? err.message : String(err) });
    }
  }

  writeState(opts.home, state);
  return result;
}

/** Links this machine to a mastyf.ai workspace without touching any agent (`mastyf-ai login`). */
export function saveConnectKey(home: string, key: string): ConnectState {
  const state: ConnectState = readConnectState(home) ?? { instanceId: randomUUID(), connectedAt: new Date().toISOString(), agents: [] };
  state.key = key;
  writeState(home, state);
  return state;
}

function isOurEntry(entry: Record<string, unknown> | undefined): boolean {
  const args = entry?.args;
  return Array.isArray(args) && args.includes('proxy') && args.includes('--config') && args.includes('--policy');
}

function removeGenerated(home: string, agentId: string, names: string[]): void {
  for (const name of names) {
    fs.rmSync(path.join(mastyfDir(home), 'mastyf-ai-configs', managedConfigFileName(agentId, name)), { force: true });
  }
}

export function disconnect(opts: { home: string }): { restored: string[]; left: string[]; failed: string[] } {
  const state = readConnectState(opts.home);
  const out = { restored: [] as string[], left: [] as string[], failed: [] as string[] };
  if (!state) return out;
  const unfinished: ConnectedAgent[] = [];
  delete state.customConfigs;

  for (const agent of state.agents) {
    const names = Object.keys(agent.originals);
    try {
      if (agent.backupPath && agent.wrappedSha && fs.existsSync(agent.backupPath) && sha(agent.configPath) === agent.wrappedSha) {
        fs.copyFileSync(agent.backupPath, agent.configPath);
        out.restored.push(...names);
        removeGenerated(opts.home, agent.id, names);
        continue;
      }
      const raw = readAgentConfig(agent.configPath);
      const servers = extractServers(raw) as ServerMap;
      const restored: string[] = [];
      const left: string[] = [];
      for (const name of names) {
        if (isOurEntry(servers[name])) {
          servers[name] = agent.originals[name]!;
          restored.push(name);
        } else {
          left.push(name); // the user changed or removed it since; theirs to keep
        }
      }
      setServers(raw, servers);
      writeAgentConfig(agent.configPath, raw, restored);
      out.restored.push(...restored);
      out.left.push(...left);
      removeGenerated(opts.home, agent.id, restored);
    } catch {
      out.failed.push(...names);
      unfinished.push(agent); // keep the undo record so it can be retried
    }
  }

  if (unfinished.length > 0 || state.key || state.handedOffTo) writeState(opts.home, { ...state, agents: unfinished });
  else fs.rmSync(statePath(opts.home), { force: true });
  return out;
}

/** The JSON to paste into an agent `connect` doesn't recognise. */
export function printableConfig(opts: {
  projectRoot: string;
  nodeCommand: string;
  home: string;
  server: string;
  upstream: { command: string; args?: string[] } | { url: string };
}): string {
  // The stdio proxy can't front a URL yet: give the working direct entry instead of one that hangs.
  if ('url' in opts.upstream) return JSON.stringify({ mcpServers: { [opts.server]: { url: opts.upstream.url } } }, null, 2);
  const configsDir = path.join(mastyfDir(opts.home), 'mastyf-ai-configs');
  fs.mkdirSync(configsDir, { recursive: true, mode: 0o700 });
  const file = path.join(configsDir, `${sanitizeFileName(opts.server)}.json`);
  fs.writeFileSync(file, JSON.stringify({ mcpServers: { [opts.server]: opts.upstream } }, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 });
  const entry = buildWrappedMcpServerEntry(
    opts.projectRoot,
    file,
    path.join(opts.projectRoot, 'default-policy.yaml'),
    undefined,
    opts.nodeCommand,
  );
  return JSON.stringify({ mcpServers: { [opts.server]: entry } }, null, 2);
}

/** Tell the site this machine is connected. Best effort: setup never fails because of it. */
export async function announce(opts: {
  key: string;
  instanceId: string;
  version: string;
  baseUrl: string;
  hostname?: string;
  fetchImpl?: typeof fetch;
}): Promise<boolean> {
  try {
    const res = await (opts.fetchImpl ?? fetch)(`${opts.baseUrl.replace(/\/$/, '')}/api/v1/instances/heartbeat`, {
      method: 'POST',
      headers: { authorization: `Bearer ${opts.key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ instanceId: opts.instanceId, version: opts.version, hostname: opts.hostname }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
