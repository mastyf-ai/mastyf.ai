/**
 * How the open-source CLI and the Mastyf Shield desktop app share one machine.
 *
 * Both put an agent's MCP servers behind the same engine, so only one of them should own each
 * server. Every entry either writes carries `env.MASTYF_WRAPPED_BY` ("cli" or "shield"); older
 * entries are recognised by shape. Shield announces itself in ~/.mastyf-ai/shield.json while it
 * runs, and when it takes over the CLI's servers it records `handedOffTo` in connect.json, after
 * which the CLI leaves those agents alone. The Shield side lives in
 * apps/mastyf-shield-desktop/agent-auto-discovery.cjs and must keep the same file names and marker.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const WRAPPED_BY_ENV = 'MASTYF_WRAPPED_BY';
export type WrappedBy = 'cli' | 'shield';

type Entry = { command?: unknown; args?: unknown; env?: unknown; _mastyf?: unknown } | null | undefined;

/** Who fronts this MCP server entry, or null when it runs direct. */
export function wrappedBy(entry: Entry): WrappedBy | null {
  if (!entry || typeof entry !== 'object') return null;
  const marker = (entry.env as Record<string, unknown> | undefined)?.[WRAPPED_BY_ENV];
  if (marker === 'cli' || marker === 'shield') return marker;
  const meta = entry._mastyf as { managed?: unknown; by?: unknown } | undefined;
  if (meta?.managed === true) return meta.by === 'cli' ? 'cli' : 'shield';
  const args = Array.isArray(entry.args) ? entry.args.map((a) => String(a)) : [];
  const command = String(entry.command ?? '').toLowerCase();
  // The CLI's shape: <node> <root>/dist/cli.js proxy --config <file> --policy <file> (or its wrapper script).
  if (args.includes('proxy') && args.includes('--config') && args.includes('--policy')) return 'cli';
  if (/mastyf[-_]ai[-_]proxy/.test(command) || args.some((a) => /mastyf[-_]ai[-_]proxy/.test(a))) return 'cli';
  // Shield's shape: mastyf proxy --policy <file> -- <original command...>
  if (args.includes('proxy') && args.includes('--')) return 'shield';
  if (command === 'mastyf' && args[0] === 'proxy') return 'shield';
  return null;
}

/** The original server behind a CLI entry, read from the per-server config the entry points at. */
export function originalFromCliEntry(entry: Entry): Record<string, unknown> | null {
  const args = Array.isArray(entry?.args) ? entry!.args.map((a) => String(a)) : [];
  const i = args.indexOf('--config');
  const file = i >= 0 ? args[i + 1] : undefined;
  if (!file) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as { mcpServers?: Record<string, Record<string, unknown>> };
    const servers = Object.values(raw.mcpServers ?? {});
    return servers.length === 1 ? servers[0]! : null;
  } catch {
    return null;
  }
}

/** The original server behind a Shield entry. */
export function originalFromShieldEntry(entry: Entry): Record<string, unknown> | null {
  const meta = entry?._mastyf as { original_command?: unknown; original_args?: unknown } | undefined;
  const env = (entry?.env ?? undefined) as Record<string, unknown> | undefined;
  const cleanEnv = env ? Object.fromEntries(Object.entries(env).filter(([k]) => k !== WRAPPED_BY_ENV)) : undefined;
  const withEnv = (o: Record<string, unknown>) => (cleanEnv && Object.keys(cleanEnv).length ? { ...o, env: cleanEnv } : o);
  if (typeof meta?.original_command === 'string') {
    return withEnv({ command: meta.original_command, args: Array.isArray(meta.original_args) ? meta.original_args : [] });
  }
  const args = Array.isArray(entry?.args) ? entry!.args.map((a) => String(a)) : [];
  const dash = args.indexOf('--');
  if (dash >= 0 && dash + 1 < args.length) return withEnv({ command: args[dash + 1], args: args.slice(dash + 2) });
  return null;
}

/** Whatever server an entry really runs, unwrapping either product's wrapper. */
export function unwrapEntry(entry: Entry): Record<string, unknown> | null {
  const by = wrappedBy(entry);
  if (by === 'cli') return originalFromCliEntry(entry);
  if (by === 'shield') return originalFromShieldEntry(entry);
  return entry && typeof entry === 'object' ? (entry as Record<string, unknown>) : null;
}

export interface ShieldPresence {
  installed: boolean;
  installPath: string | null;
  running: boolean;
  version: string | null;
  engineVersion: string | null;
  startedAt: string | null;
}

/** Where the installer puts the app on each platform. */
export function shieldInstallPaths(home: string = os.homedir(), platform: NodeJS.Platform = process.platform): string[] {
  if (platform === 'darwin') return ['/Applications/Mastyf Shield.app', path.join(home, 'Applications', 'Mastyf Shield.app')];
  if (platform === 'win32') {
    const local = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    return [path.join(local, 'Programs', 'Mastyf Shield', 'Mastyf Shield.exe'), path.join(local, 'Programs', 'mastyf-shield', 'Mastyf Shield.exe')];
  }
  return ['/opt/Mastyf Shield/mastyf-shield', '/usr/bin/mastyf-shield', path.join(home, 'Applications', 'Mastyf-Shield.AppImage')];
}

export const shieldPresenceFile = (home: string = os.homedir()) => path.join(home, '.mastyf-ai', 'shield.json');

function pidAlive(pid: unknown): boolean {
  if (typeof pid !== 'number' || !Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === 'EPERM';
  }
}

export function detectShield(opts: { home?: string; platform?: NodeJS.Platform; exists?: (p: string) => boolean } = {}): ShieldPresence {
  const home = opts.home ?? os.homedir();
  const exists = opts.exists ?? fs.existsSync;
  const installPath = shieldInstallPaths(home, opts.platform).find((p) => exists(p)) ?? null;
  let announced: { pid?: unknown; version?: unknown; engineVersion?: unknown; startedAt?: unknown } | null = null;
  try {
    announced = JSON.parse(fs.readFileSync(shieldPresenceFile(home), 'utf8'));
  } catch {
    announced = null;
  }
  const running = announced ? pidAlive(announced.pid) : false;
  return {
    installed: Boolean(installPath) || Boolean(announced),
    installPath,
    running,
    version: typeof announced?.version === 'string' ? announced.version : null,
    engineVersion: typeof announced?.engineVersion === 'string' ? announced.engineVersion : null,
    startedAt: running && typeof announced?.startedAt === 'string' ? announced.startedAt : null,
  };
}

export interface Handoff {
  app: 'shield';
  at: string;
  servers: string[];
}

/** Set when Shield took over the CLI's servers; the CLI then stops wrapping on this machine. */
export function readHandoff(home: string = os.homedir()): Handoff | null {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(home, '.mastyf-ai', 'connect.json'), 'utf8')) as { handedOffTo?: Handoff };
    return raw.handedOffTo?.app === 'shield' ? raw.handedOffTo : null;
  } catch {
    return null;
  }
}

/** Asks a Shield that starts later (or is running and polls) to take the CLI's servers over. */
export const handoffRequestFile = (home: string = os.homedir()) => path.join(home, '.mastyf-ai', 'handoff-request.json');

export function requestHandoff(home: string = os.homedir(), cliVersion = 'unknown'): string {
  const file = handoffRequestFile(home);
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, JSON.stringify({ requestedAt: new Date().toISOString(), cliVersion }, null, 2) + '\n', { mode: 0o600 });
  return file;
}

/** Engine versions differ by more than a patch: worth telling the user. */
export function engineMismatch(cliVersion: string, shieldEngine: string | null): boolean {
  if (!shieldEngine) return false;
  const mm = (v: string) => v.replace(/^v/, '').split('.').slice(0, 2).join('.');
  return mm(cliVersion) !== mm(shieldEngine);
}
