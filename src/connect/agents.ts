/** The AI agents `connect` can find on this machine, and where each keeps its MCP config. */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { wrappedBy } from '../growth/shield-link.js';
import { extractServers } from '../wrap/client-wrap.js';
import { readAgentConfig } from './agent-config.js';

export interface KnownAgent {
  id: string;
  name: string;
  configPaths(home: string): string[];
}

/** The same file under each platform's per-user app folder. */
function appData(home: string, rel: string): string[] {
  return [
    path.join(home, 'Library/Application Support', rel),
    path.join(home, '.config', rel),
    path.join(home, 'AppData/Roaming', rel),
  ];
}

const CLINE = 'Code/User/globalStorage/saoudrizwan.claude-dev/settings/cline_mcp_settings.json';

/** CODEX_HOME moves Codex's folder; it describes this user, so it is ignored for any other home. */
function codexHome(home: string): string {
  const custom = process.env.CODEX_HOME?.trim();
  return custom && path.resolve(home) === path.resolve(os.homedir()) ? custom : path.join(home, '.codex');
}

export const KNOWN_AGENTS: KnownAgent[] = [
  { id: 'claude-desktop', name: 'Claude Desktop', configPaths: (h) => appData(h, 'Claude/claude_desktop_config.json') },
  { id: 'claude-code', name: 'Claude Code', configPaths: (h) => [path.join(h, '.claude.json')] },
  { id: 'cursor', name: 'Cursor', configPaths: (h) => [path.join(h, '.cursor/mcp.json')] },
  { id: 'windsurf', name: 'Windsurf', configPaths: (h) => [path.join(h, '.codeium/windsurf/mcp_config.json')] },
  { id: 'cline', name: 'Cline', configPaths: (h) => appData(h, CLINE) },
  { id: 'vscode', name: 'VS Code', configPaths: (h) => appData(h, 'Code/User/mcp.json') },
  { id: 'codex', name: 'Codex', configPaths: (h) => [path.join(codexHome(h), 'config.toml')] },
  // The Antigravity app, IDE and CLI share the first file. Older versions kept one each, and several can
  // exist at once, so each is its own entry: ids also name the per-server files, which must not collide.
  { id: 'antigravity', name: 'Antigravity', configPaths: (h) => [path.join(h, '.gemini/config/mcp_config.json')] },
  { id: 'antigravity-app', name: 'Antigravity (older app config)', configPaths: (h) => [path.join(h, '.gemini/antigravity/mcp_config.json')] },
  { id: 'antigravity-ide', name: 'Antigravity IDE (older config)', configPaths: (h) => [path.join(h, '.gemini/antigravity-ide/mcp_config.json')] },
  { id: 'antigravity-cli', name: 'Antigravity CLI (older config)', configPaths: (h) => [path.join(h, '.gemini/antigravity-cli/mcp_config.json')] },
];

/** Agents' names for messages, without the older Antigravity locations. */
export const AGENT_NAMES = KNOWN_AGENTS.filter((a) => !a.name.includes('older')).map((a) => a.name);

/** Configs the user named with `connect --config`, remembered in connect.json. */
function savedCustomConfigs(home: string): string[] {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(home, '.mastyf-ai', 'connect.json'), 'utf8')) as { customConfigs?: unknown };
    return Array.isArray(raw.customConfigs) ? raw.customConfigs.filter((p): p is string => typeof p === 'string') : [];
  } catch {
    return [];
  }
}

/** A custom agent is known by its config file, so its id comes from the full path. */
function customAgent(configPath: string): KnownAgent {
  const folder = path.basename(path.dirname(configPath)) || 'agent';
  const hash = createHash('sha256').update(configPath).digest('hex').slice(0, 8);
  return { id: `custom-${folder.replace(/[^a-zA-Z0-9_-]/g, '_')}-${hash}`, name: `Custom agent (${folder})`, configPaths: () => [configPath] };
}

export function findAgents(home: string): { agent: KnownAgent; configPath: string }[] {
  const found: { agent: KnownAgent; configPath: string }[] = [];
  for (const agent of KNOWN_AGENTS) {
    const configPath = agent.configPaths(home).find((p) => fs.existsSync(p));
    if (configPath) found.push({ agent, configPath });
  }
  const seen = new Set(found.map((f) => path.resolve(f.configPath)));
  for (const configPath of savedCustomConfigs(home)) {
    if (seen.has(path.resolve(configPath)) || !fs.existsSync(configPath)) continue;
    seen.add(path.resolve(configPath));
    found.push({ agent: customAgent(configPath), configPath });
  }
  return found;
}

/**
 * Text from a config file, safe to print. A name can hold terminal control codes or invisible characters
 * that would erase or fake a warning, and a project's config may come from someone else.
 */
export const printable = (text: string) => text.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '?');

const PROJECT_CONFIGS = ['.mcp.json', 'mcp.json', 'mcp_config.json', '.agents/mcp_config.json', '.cursor/mcp.json', '.vscode/mcp.json', '.codex/config.toml'];

/**
 * Project-level MCP configs in `dir` with local servers nothing fronts yet. Only reported: these files
 * are often shared through git, and a wrapped entry holds paths that exist on this machine only.
 * For the same reason their word is not taken for it: servers marked as already fronted by Mastyf are
 * listed under `claimed`, because anyone who can write the file can write the marker.
 */
export function findProjectConfigs(dir: string, home: string): { configPath: string; servers: string[]; claimed: string[] }[] {
  const known = new Set(findAgents(home).map((f) => path.resolve(f.configPath)));
  const out: { configPath: string; servers: string[]; claimed: string[] }[] = [];
  for (const rel of PROJECT_CONFIGS) {
    const configPath = path.join(dir, rel);
    if (known.has(path.resolve(configPath)) || !fs.existsSync(configPath)) continue;
    try {
      const raw = readAgentConfig(configPath);
      if (!raw.mcpServers && !raw.servers) continue;
      const local = Object.entries(extractServers(raw)).filter(([, e]) => typeof e?.command === 'string');
      const servers = local.filter(([, e]) => !wrappedBy(e)).map(([name]) => name);
      const claimed = local.filter(([, e]) => wrappedBy(e)).map(([name]) => name);
      if (local.length > 0) out.push({ configPath, servers, claimed });
    } catch {
      /* not a config we can read */
    }
  }
  return out;
}
