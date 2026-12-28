/**
 * Reading and writing an agent's MCP config, whichever format it uses. Codex keeps its servers in TOML
 * under `mcp_servers`; the rest use JSON. Callers always see `{ mcpServers }` (or VS Code's `{ servers }`).
 */
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { parse, stringify } from 'smol-toml';
import { decodeConfigFile, parseJsonConfig, parseTomlConfig } from '../utils/config-encoding.js';

type Entry = Record<string, unknown>;

/** The wrapped server starts Mastyf first, which can pass Codex's default limit of 10 seconds. */
const CODEX_MIN_STARTUP_SEC = 60;

export const isToml = (file: string) => path.extname(file).toLowerCase() === '.toml';

export function readAgentConfig(file: string): Record<string, unknown> {
  const text = decodeConfigFile(fs.readFileSync(file));
  // Agents create the file empty before any server is added.
  if (!text.trim()) return {};
  if (!isToml(file)) return parseJsonConfig(text) as Record<string, unknown>;
  const { mcp_servers: mcpServers } = parseTomlConfig(text);
  return mcpServers ? { mcpServers } : {};
}

/** Writes the config back. In TOML only the servers named in `changed` are touched. */
export function writeAgentConfig(file: string, raw: Record<string, unknown>, changed: string[]): void {
  if (!isToml(file)) {
    fs.writeFileSync(file, JSON.stringify(raw, null, 2) + '\n', 'utf-8');
    return;
  }
  const servers = (raw.mcpServers ?? {}) as Record<string, Entry>;
  let text = decodeConfigFile(fs.readFileSync(file));
  for (const name of changed) text = replaceCodexServer(text, name, servers[name]!);
  fs.writeFileSync(file, text, 'utf-8');
}

/**
 * A wrapped entry in the form Codex documents: no `transport`/`type`, and time for the proxy to start.
 * Codex hands `env_vars` to the proxy, which passes on only what it is told to, so their names go along.
 */
export function toCodexEntry(entry: Entry): Entry {
  const { transport: _t, type: _y, startup_timeout_ms: ms, ...rest } = entry;
  const current = Number(rest.startup_timeout_sec ?? (ms === undefined ? 0 : Number(ms) / 1000)) || 0;
  const forwarded = (Array.isArray(rest.env_vars) ? rest.env_vars : [])
    .map((v) => (typeof v === 'string' ? v : (v as { name?: unknown } | null)?.name))
    .filter((v): v is string => typeof v === 'string' && v !== '');
  const env = { ...(rest.env as Record<string, string> | undefined), ...(forwarded.length ? { MASTYF_AI_PASS_ENV: forwarded.join(',') } : {}) };
  return { ...rest, env, startup_timeout_sec: Math.max(current, CODEX_MIN_STARTUP_SEC) };
}

/** The key path of a `[a.b]` or `[[a.b]]` line, or null for any other line. */
function headerPath(line: string): string[] | null {
  if (!/^\s*\[/.test(line)) return null;
  let node: unknown;
  try {
    node = parse(line);
  } catch {
    return null;
  }
  const keys: string[] = [];
  for (;;) {
    if (Array.isArray(node)) node = node[0];
    const [key] = Object.keys(node as object);
    if (key === undefined) return keys;
    keys.push(key);
    node = (node as Entry)[key];
  }
}

const plain = (value: unknown) => JSON.parse(JSON.stringify(value)) as unknown;

/**
 * Swaps one `[mcp_servers.<name>]` table, with its sub-tables, for `entry`; the rest of the text, comments
 * included, stays as written. The result is parsed and compared with what was meant, so a layout this
 * can't edit (inline tables, say) throws instead of damaging the user's file.
 */
export function replaceCodexServer(text: string, name: string, entry: Entry): string {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  const headers = lines.flatMap((line, at) => {
    const keys = headerPath(line);
    return keys ? [{ at, ours: keys[0] === 'mcp_servers' && keys[1] === name }] : [];
  });
  const drop = new Set<number>();
  let insertAt = -1;
  headers.forEach(({ at, ours }, i) => {
    if (!ours) return;
    let end = headers[i + 1]?.at ?? lines.length;
    // Blank lines and comments just above the next table belong to that table.
    while (end > at + 1 && /^\s*(#.*)?$/.test(lines[end - 1]!)) end--;
    if (insertAt < 0) insertAt = at;
    for (let n = at; n < end; n++) drop.add(n);
  });

  const block = stringify({ mcp_servers: { [name]: entry } }).trimEnd().split('\n');
  const next = lines.flatMap((line, n) => [...(n === insertAt ? block : []), ...(drop.has(n) ? [] : [line])]).join(eol);

  const wanted = parse(text) as { mcp_servers?: Record<string, unknown> };
  wanted.mcp_servers = { ...wanted.mcp_servers, [name]: entry };
  let ok = false;
  try {
    ok = insertAt >= 0 && isDeepStrictEqual(plain(parse(next)), plain(wanted));
  } catch {
    /* not valid TOML any more */
  }
  if (!ok) throw new Error(`"${name}" is written in a TOML layout Mastyf AI can't edit safely; use a [mcp_servers.${name}] table`);
  return next;
}

export function extractServers(raw: Record<string, unknown>): Record<string, Record<string, unknown>> {
  if (raw.mcpServers && typeof raw.mcpServers === 'object') {
    return raw.mcpServers as Record<string, Record<string, unknown>>;
  }
  if (raw.servers && typeof raw.servers === 'object') {
    return raw.servers as Record<string, Record<string, unknown>>;
  }
  return raw as Record<string, Record<string, unknown>>;
}

export function setServers(raw: Record<string, unknown>, servers: Record<string, Record<string, unknown>>): void {
  if ('mcpServers' in raw || !('servers' in raw)) {
    raw.mcpServers = servers;
  } else {
    raw.servers = servers;
  }
}
