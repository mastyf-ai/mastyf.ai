/**
 * Every MCP server configured on this machine, across the agents `connect` knows, with what really
 * runs behind any Mastyf wrapper and which published package it is.
 */
import os from 'node:os';
import { readAgentConfig } from '../connect/agent-config.js';
import { findAgents } from '../connect/agents.js';
import { extractServers } from '../wrap/client-wrap.js';
import { packageFromEntry, type PackageUse } from './package-id.js';
import { unwrapEntry, wrappedBy, type WrappedBy } from './shield-link.js';

export interface InstalledServer {
  agentId: string;
  agentName: string;
  configPath: string;
  name: string;
  transport: 'stdio' | 'http';
  wrappedBy: WrappedBy | null;
  /** The server as the agent would run it without Mastyf. */
  original: Record<string, unknown> | null;
  pkg: PackageUse | null;
}

export function serversInConfig(raw: Record<string, unknown>, meta: { agentId: string; agentName: string; configPath: string }): InstalledServer[] {
  const out: InstalledServer[] = [];
  const add = (servers: Record<string, unknown>) => {
    for (const [name, entry] of Object.entries(servers)) {
      if (!entry || typeof entry !== 'object' || name === 'mastyf-ai') continue;
      const e = entry as Record<string, unknown>;
      const by = wrappedBy(e);
      const original = unwrapEntry(e);
      const server = original ?? e;
      // Windsurf and Antigravity call it serverUrl.
      const isHttp = typeof (server.url ?? server.serverUrl) === 'string' && !server.command;
      out.push({ ...meta, name, transport: isHttp ? 'http' : 'stdio', wrappedBy: by, original, pkg: packageFromEntry(original) });
    }
  };
  add(extractServers(raw) as Record<string, unknown>);
  for (const project of Object.values((raw.projects ?? {}) as Record<string, { mcpServers?: Record<string, unknown> }>)) {
    if (project?.mcpServers) add(project.mcpServers);
  }
  return out;
}

export function installedServers(home: string = os.homedir()): InstalledServer[] {
  const out: InstalledServer[] = [];
  for (const { agent, configPath } of findAgents(home)) {
    try {
      const raw = readAgentConfig(configPath);
      if (!raw.mcpServers && !raw.servers && !raw.projects) continue;
      out.push(...serversInConfig(raw, { agentId: agent.id, agentName: agent.name, configPath }));
    } catch {
      /* unreadable or JSON with comments: skipped */
    }
  }
  return out;
}
