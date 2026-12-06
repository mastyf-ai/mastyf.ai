/**
 * Mastyf Shield Desktop — 1-Click Agent Auto-Discovery & Mediation Engine.
 *
 * Scans host AI developer tools (Claude Desktop, Cursor, Windsurf, Cline)
 * for MCP configurations, inspects server mediation state, and performs
 * atomic 1-click protection with timestamped backups and zero config loss.
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');

function clientsFor(home) {
  const appData = process.env.APPDATA || path.join(home, 'AppData/Roaming');
  return [
    { id: 'claude', name: 'Claude Desktop', paths: [
      path.join(home, 'Library/Application Support/Claude/claude_desktop_config.json'),
      path.join(home, '.config/Claude/claude_desktop_config.json'),
      path.join(appData, 'Claude/claude_desktop_config.json'),
    ] },
    { id: 'cursor', name: 'Cursor', paths: [
      path.join(home, '.cursor/mcp.json'),
      path.join(home, 'Library/Application Support/Cursor/User/globalStorage/cursor.mcp/mcp.json'),
      path.join(home, '.config/Cursor/User/globalStorage/cursor.mcp/mcp.json'),
      path.join(appData, 'Cursor/User/globalStorage/cursor.mcp/mcp.json'),
    ] },
    { id: 'windsurf', name: 'Windsurf', paths: [
      path.join(home, '.codeium/windsurf/mcp_config.json'),
      path.join(home, '.config/windsurf/mcp_config.json'),
    ] },
    { id: 'cline', name: 'Cline (VS Code)', paths: [
      path.join(home, 'Library/Application Support/Code/User/globalStorage/saoudrizwan.claude-dev/settings/cline_mcp_settings.json'),
      path.join(home, '.config/Code/User/globalStorage/saoudrizwan.claude-dev/settings/cline_mcp_settings.json'),
      path.join(appData, 'Code/User/globalStorage/saoudrizwan.claude-dev/settings/cline_mcp_settings.json'),
    ] },
  ];
}

const KNOWN_CLIENTS = clientsFor(os.homedir());

function resolveActiveConfigPath(clientDef) {
  for (const candidate of clientDef.paths) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function resolvePolicyPath(repoRoot) {
  const candidates = [
    process.env.MASTYF_SHIELD_POLICY,
    path.join(os.homedir(), '.mastyf/active_policy.yaml'),
    path.join(repoRoot, 'default-policy.yaml'),
    path.join(os.homedir(), '.mastyf/default-policy.yaml'),
  ].filter(Boolean);

  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return candidates[0] || path.join(os.homedir(), '.mastyf/active_policy.yaml');
}

function isServerProtected(server) {
  if (!server || typeof server !== 'object') return false;
  
  // 1. Explicit Mastyf marker check
  if (server._mastyf && server._mastyf.managed === true) {
    return true;
  }

  // 2. Command check
  const cmd = String(server.command || '').trim().toLowerCase();
  const args = Array.isArray(server.args) ? server.args.map((a) => String(a).trim().toLowerCase()) : [];

  if (cmd === 'mastyf' && args[0] === 'proxy') {
    return true;
  }
  if (cmd.includes('mastyf-ai-proxy') || cmd.includes('mastyf_ai_proxy')) {
    return true;
  }
  if (args.includes('proxy') && (args.includes('--policy') || args.includes('-p'))) {
    return true;
  }

  return false;
}

function extractServers(raw) {
  if (raw && typeof raw === 'object') {
    if (raw.mcpServers && typeof raw.mcpServers === 'object') {
      return raw.mcpServers;
    }
    if (raw.servers && typeof raw.servers === 'object') {
      return raw.servers;
    }
  }
  return {};
}

function setServers(raw, servers) {
  if ('servers' in raw && !('mcpServers' in raw)) {
    raw.servers = servers;
  } else {
    raw.mcpServers = servers;
  }
}

function findBackupsForFile(filePath) {
  const dir = path.dirname(filePath);
  const base = path.basename(filePath);
  try {
    const files = fs.readdirSync(dir);
    return files
      .filter((f) => f.startsWith(`${base}.bak.`))
      .map((f) => path.join(dir, f))
      .sort((a, b) => {
        try {
          return fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs;
        } catch {
          return 0;
        }
      });
  } catch {
    return [];
  }
}

/**
 * Scan host system for all AI developer clients and return protection status.
 */
function discoverAllAgents(opts = {}) {
  const results = [];

  for (const clientDef of KNOWN_CLIENTS) {
    const configPath = resolveActiveConfigPath(clientDef);
    if (!configPath) {
      results.push({
        id: clientDef.id,
        name: clientDef.name,
        installed: false,
        configPath: clientDef.paths[0],
        totalServers: 0,
        protectedServers: 0,
        unprotectedServers: 0,
        unprotectedNames: [],
        urlOnlyServers: 0,
        isFullyProtected: false,
        servers: [],
        backups: [],
      });
      continue;
    }

    try {
      const rawContent = fs.readFileSync(configPath, 'utf-8');
      const parsed = JSON.parse(rawContent);
      const serverMap = extractServers(parsed);
      const serverNames = Object.keys(serverMap);

      const serverDetails = [];
      let protectedCount = 0;
      let unprotectedCount = 0;
      let urlOnlyCount = 0;
      const unprotectedNames = [];

      for (const name of serverNames) {
        const s = serverMap[name];
        const isUrl = Boolean(s.url && !s.command);
        const isProt = isServerProtected(s);

        if (isUrl) {
          urlOnlyCount++;
        } else if (isProt) {
          protectedCount++;
        } else {
          unprotectedCount++;
          unprotectedNames.push(name);
        }

        serverDetails.push({
          name,
          command: s.command || null,
          isProtected: isProt,
          isUrlOnly: isUrl,
          args: Array.isArray(s.args) ? s.args : [],
          hasEnv: Boolean(s.env && Object.keys(s.env).length > 0),
          managedMarker: s._mastyf || null,
        });
      }

      const backups = findBackupsForFile(configPath);

      results.push({
        id: clientDef.id,
        name: clientDef.name,
        installed: true,
        configPath,
        totalServers: serverNames.length,
        protectedServers: protectedCount,
        unprotectedServers: unprotectedCount,
        unprotectedNames,
        urlOnlyServers: urlOnlyCount,
        isFullyProtected: unprotectedCount === 0 && serverNames.length > 0,
        servers: serverDetails,
        backups,
      });
    } catch (err) {
      results.push({
        id: clientDef.id,
        name: clientDef.name,
        installed: true,
        configPath,
        error: String(err.message || err),
        totalServers: 0,
        protectedServers: 0,
        unprotectedServers: 0,
        unprotectedNames: [],
        urlOnlyServers: 0,
        isFullyProtected: false,
        servers: [],
        backups: [],
      });
    }
  }

  return results;
}

/**
 * Atomic file writer with sync.
 */
function atomicWriteJsonSync(targetPath, data) {
  const tmpPath = `${targetPath}.tmp.${Date.now()}`;
  const serialized = JSON.stringify(data, null, 2) + '\n';
  fs.writeFileSync(tmpPath, serialized, 'utf-8');
  try {
    fs.renameSync(tmpPath, targetPath);
  } catch (err) {
    // Fallback if cross-device or permission hiccup
    fs.copyFileSync(tmpPath, targetPath);
    try {
      fs.unlinkSync(tmpPath);
    } catch {}
  }
}

/** Marker both products write into the entries they own (see src/growth/shield-link.ts). */
const WRAPPED_BY_ENV = 'MASTYF_WRAPPED_BY';

/** Shield's wrapper around one original stdio server. */
function shieldEntry(server, policyPath) {
  const origCommand = server.command;
  const origArgs = Array.isArray(server.args) ? [...server.args] : [];
  const origSha = crypto.createHash('sha256').update(JSON.stringify(server)).digest('hex');
  return {
    command: 'mastyf',
    args: ['proxy', '--policy', policyPath, '--', origCommand, ...origArgs],
    env: { ...(server.env || {}), [WRAPPED_BY_ENV]: 'shield' },
    _mastyf: {
      managed: true,
      by: 'shield',
      version: 1,
      original_command: origCommand,
      original_args: origArgs,
      original_sha256: origSha,
      policy_path: policyPath,
      timestamp: new Date().toISOString(),
    },
  };
}

/** Who fronts an entry: 'cli', 'shield' or null. Same rules as the CLI's wrappedBy(). */
function wrappedBy(server) {
  if (!server || typeof server !== 'object') return null;
  const marker = server.env && server.env[WRAPPED_BY_ENV];
  if (marker === 'cli' || marker === 'shield') return marker;
  if (server._mastyf && server._mastyf.managed === true) return server._mastyf.by === 'cli' ? 'cli' : 'shield';
  const args = Array.isArray(server.args) ? server.args.map((a) => String(a)) : [];
  const cmd = String(server.command || '').toLowerCase();
  if (args.includes('proxy') && args.includes('--config') && args.includes('--policy')) return 'cli';
  if (/mastyf[-_]ai[-_]proxy/.test(cmd) || args.some((a) => /mastyf[-_]ai[-_]proxy/.test(a))) return 'cli';
  if (args.includes('proxy') && args.includes('--')) return 'shield';
  if (cmd === 'mastyf' && args[0] === 'proxy') return 'shield';
  return null;
}

/** The original server behind a CLI entry, from the per-server config file it points at. */
function cliOriginal(entry) {
  const args = Array.isArray(entry && entry.args) ? entry.args.map((a) => String(a)) : [];
  const i = args.indexOf('--config');
  if (i < 0 || !args[i + 1]) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(args[i + 1], 'utf-8'));
    const servers = Object.values((raw && raw.mcpServers) || {});
    return servers.length === 1 ? servers[0] : null;
  } catch {
    return null;
  }
}

function connectStatePath(home) {
  return path.join(home, '.mastyf-ai', 'connect.json');
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf-8'));
  } catch {
    return null;
  }
}

/** Every agent config the CLI may have wrapped: the ones its connect.json lists plus Shield's own list. */
function candidateConfigs(home, clients) {
  const out = new Set();
  const state = readJson(connectStatePath(home));
  for (const a of (state && state.agents) || []) if (a && a.configPath && fs.existsSync(a.configPath)) out.add(a.configPath);
  for (const c of clients || clientsFor(home)) {
    const p = resolveActiveConfigPath(c);
    if (p) out.add(p);
  }
  return [...out];
}

/** The MCP servers on this machine that the open-source CLI fronts (and Shield could take over). */
function findCliWrapped(opts = {}) {
  const home = opts.home || os.homedir();
  const found = [];
  for (const configPath of candidateConfigs(home, opts.clients)) {
    const raw = readJson(configPath);
    if (!raw) continue;
    const servers = extractServers(raw);
    for (const name of Object.keys(servers)) if (wrappedBy(servers[name]) === 'cli') found.push({ configPath, name });
  }
  return found;
}

/**
 * Takes over the servers the open-source CLI protects: each is rewrapped as Shield's, from the
 * original the CLI recorded (or its per-server config). connect.json then records the handoff, so
 * the CLI stops wrapping this machine, and keeps the workspace key for the cloud features.
 */
function adoptCliServers(opts = {}) {
  const home = opts.home || os.homedir();
  const policyPath = opts.policyPath || resolvePolicyPath(opts.repoRoot || path.resolve(__dirname, '../..'));
  const statePath = connectStatePath(home);
  const state = readJson(statePath);
  const recorded = new Map();
  for (const a of (state && state.agents) || []) recorded.set(a.configPath, a.originals || {});

  const adopted = [];
  const skipped = [];
  for (const configPath of candidateConfigs(home, opts.clients)) {
    const raw = readJson(configPath);
    if (!raw) continue;
    const servers = extractServers(raw);
    const next = { ...servers };
    let changed = 0;
    for (const name of Object.keys(servers)) {
      if (wrappedBy(servers[name]) !== 'cli') continue;
      const original = (recorded.get(configPath) || {})[name] || cliOriginal(servers[name]);
      if (!original || typeof original.command !== 'string') {
        skipped.push({ configPath, name, reason: 'original server not found' });
        continue;
      }
      next[name] = shieldEntry(original, policyPath);
      adopted.push({ configPath, name });
      changed++;
    }
    if (changed > 0) {
      fs.copyFileSync(configPath, `${configPath}.bak.${Date.now()}`);
      setServers(raw, next);
      atomicWriteJsonSync(configPath, raw);
    }
  }

  if (adopted.length > 0 || (state && !state.handedOffTo)) {
    const now = (opts.now || new Date()).toISOString();
    const nextState = state || { instanceId: crypto.randomUUID(), connectedAt: now, agents: [] };
    const taken = new Set(adopted.map((a) => `${a.configPath}\n${a.name}`));
    nextState.agents = (nextState.agents || [])
      .map((a) => ({ ...a, originals: Object.fromEntries(Object.entries(a.originals || {}).filter(([n]) => !taken.has(`${a.configPath}\n${n}`))) }))
      .filter((a) => Object.keys(a.originals).length > 0);
    nextState.handedOffTo = { app: 'shield', at: now, servers: adopted.map((a) => a.name) };
    fs.mkdirSync(path.dirname(statePath), { recursive: true, mode: 0o700 });
    fs.writeFileSync(statePath, JSON.stringify(nextState, null, 2) + '\n', { mode: 0o600 });
  }
  try {
    fs.rmSync(path.join(home, '.mastyf-ai', 'handoff-request.json'), { force: true });
  } catch {}
  return { ok: true, adopted, skipped, key: (state && state.key) || null };
}

/**
 * 1-Click Protect an agent client.
 * Injects Mastyf proxy with policy and creates timestamped backup.
 */
function protectAgent(clientId, opts = {}) {
  const repoRoot = opts.repoRoot || path.resolve(__dirname, '../..');
  const policyPath = opts.policyPath || resolvePolicyPath(repoRoot);
  const clientDef = KNOWN_CLIENTS.find((c) => c.id === clientId);

  if (!clientDef) {
    return { ok: false, error: `Unknown client identifier "${clientId}"` };
  }

  const configPath = resolveActiveConfigPath(clientDef);
  if (!configPath) {
    return { ok: false, error: `${clientDef.name} configuration not found on this system.` };
  }

  try {
    const rawContent = fs.readFileSync(configPath, 'utf-8');
    const parsed = JSON.parse(rawContent);
    const serverMap = extractServers(parsed);
    const serverNames = Object.keys(serverMap);

    if (serverNames.length === 0) {
      return {
        ok: true,
        clientId,
        clientName: clientDef.name,
        configPath,
        protectedCount: 0,
        alreadyProtectedCount: 0,
        message: 'No MCP servers defined in configuration.',
      };
    }

    // Create timestamped backup before any modifications
    const timestamp = Date.now();
    const backupPath = `${configPath}.bak.${timestamp}`;
    fs.copyFileSync(configPath, backupPath);

    let newlyProtected = 0;
    let alreadyProtected = 0;
    let skippedUrlOnly = 0;
    const modifiedServers = { ...serverMap };

    for (const name of serverNames) {
      const server = serverMap[name];

      // Skip remote SSE / URL-only servers
      if (server.url && !server.command) {
        skippedUrlOnly++;
        continue;
      }

      if (isServerProtected(server)) {
        alreadyProtected++;
        continue;
      }

      modifiedServers[name] = shieldEntry(server, policyPath);
      newlyProtected++;
    }

    setServers(parsed, modifiedServers);
    atomicWriteJsonSync(configPath, parsed);

    return {
      ok: true,
      clientId,
      clientName: clientDef.name,
      configPath,
      backupPath,
      newlyProtected,
      alreadyProtected,
      skippedUrlOnly,
      totalServers: serverNames.length,
      policyPath,
      message: `Successfully protected ${newlyProtected} MCP servers in ${clientDef.name}.`,
    };
  } catch (err) {
    return {
      ok: false,
      clientId,
      clientName: clientDef.name,
      error: `Failed to protect ${clientDef.name}: ${err.message || String(err)}`,
    };
  }
}

/**
 * 1-Click Revert an agent client from its Mastyf proxy wrapping.
 */
function unprotectAgent(clientId, opts = {}) {
  const clientDef = KNOWN_CLIENTS.find((c) => c.id === clientId);
  if (!clientDef) {
    return { ok: false, error: `Unknown client identifier "${clientId}"` };
  }

  const configPath = resolveActiveConfigPath(clientDef);
  if (!configPath) {
    return { ok: false, error: `${clientDef.name} configuration not found on this system.` };
  }

  try {
    // Check if user requested restoring from backup directly
    if (opts.useBackup) {
      const backups = findBackupsForFile(configPath);
      if (backups.length === 0) {
        return { ok: false, error: `No backup files found for ${clientDef.name}` };
      }
      const targetBackup = backups[0]; // most recent
      // Save current as pre-revert safety
      fs.copyFileSync(configPath, `${configPath}.pre-revert.${Date.now()}`);
      fs.copyFileSync(targetBackup, configPath);
      return {
        ok: true,
        clientId,
        clientName: clientDef.name,
        restoredFromBackup: targetBackup,
        message: `Restored ${clientDef.name} configuration from ${path.basename(targetBackup)}`,
      };
    }

    // In-place clean unwrap
    const rawContent = fs.readFileSync(configPath, 'utf-8');
    const parsed = JSON.parse(rawContent);
    const serverMap = extractServers(parsed);
    const serverNames = Object.keys(serverMap);

    let revertedCount = 0;
    const modifiedServers = { ...serverMap };

    for (const name of serverNames) {
      const s = serverMap[name];
      if (!isServerProtected(s)) continue;

      let restoredCommand = null;
      let restoredArgs = [];

      // 1. From _mastyf marker
      if (s._mastyf && s._mastyf.original_command) {
        restoredCommand = s._mastyf.original_command;
        restoredArgs = s._mastyf.original_args || [];
      } else if (Array.isArray(s.args)) {
        // 2. Parse from argv after '--'
        const dashIdx = s.args.indexOf('--');
        if (dashIdx !== -1 && dashIdx + 1 < s.args.length) {
          restoredCommand = s.args[dashIdx + 1];
          restoredArgs = s.args.slice(dashIdx + 2);
        }
      }

      if (restoredCommand) {
        const unwrapped = {
          command: restoredCommand,
          args: restoredArgs,
        };
        if (s.env) unwrapped.env = { ...s.env };
        delete unwrapped._mastyf;
        modifiedServers[name] = unwrapped;
        revertedCount++;
      }
    }

    if (revertedCount > 0) {
      // Save safety backup before writing unwrap
      fs.copyFileSync(configPath, `${configPath}.pre-revert.${Date.now()}`);
      setServers(parsed, modifiedServers);
      atomicWriteJsonSync(configPath, parsed);
    }

    return {
      ok: true,
      clientId,
      clientName: clientDef.name,
      revertedCount,
      message: `Reverted ${revertedCount} MCP servers in ${clientDef.name} to direct execution.`,
    };
  } catch (err) {
    return {
      ok: false,
      clientId,
      clientName: clientDef.name,
      error: `Failed to revert ${clientDef.name}: ${err.message || String(err)}`,
    };
  }
}

/**
 * Protect all discovered clients in one shot.
 */
function protectAllAgents(opts = {}) {
  const discovered = discoverAllAgents(opts);
  const installed = discovered.filter((c) => c.installed && c.totalServers > 0);
  const results = [];

  for (const client of installed) {
    const res = protectAgent(client.id, opts);
    results.push(res);
  }

  return {
    ok: true,
    clients: results,
    totalNewlyProtected: results.reduce((acc, r) => acc + (r.newlyProtected || 0), 0),
    totalAlreadyProtected: results.reduce((acc, r) => acc + (r.alreadyProtected || 0), 0),
  };
}

module.exports = {
  KNOWN_CLIENTS,
  clientsFor,
  wrappedBy,
  shieldEntry,
  findCliWrapped,
  adoptCliServers,
  discoverAllAgents,
  protectAgent,
  unprotectAgent,
  protectAllAgents,
  isServerProtected,
  resolveActiveConfigPath,
  resolvePolicyPath,
};
