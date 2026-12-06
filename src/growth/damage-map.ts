/**
 * Worst case, from the configuration alone: what the agents on this machine could do through their
 * MCP servers if one were manipulated. Built from the tool lists the proxy has seen (cached
 * locally), the tools called so far and, for servers never run through the proxy, the kind of server.
 * A static, public heuristic; it is an inventory of reach, not a verdict.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export type Capability = 'destroy' | 'move_money' | 'send_external' | 'run_code' | 'change_access' | 'read_secrets' | 'write_data';

export const CAPABILITY_TEXT: Record<Capability, string> = {
  destroy: 'delete or wipe data',
  move_money: 'move money',
  send_external: 'send data outside (email, messages, web requests)',
  run_code: 'run commands or code',
  change_access: 'change who has access',
  read_secrets: 'read secrets and credentials',
  write_data: 'change files, records or code',
};

/** Most damaging first. */
export const CAPABILITY_ORDER: Capability[] = ['move_money', 'destroy', 'change_access', 'send_external', 'run_code', 'read_secrets', 'write_data'];

const TOOL_RULES: Array<[Capability, RegExp]> = [
  ['move_money', /(payment|payout|refund|transfer|charge|invoice|checkout|withdraw|wire|pay_|_pay\b|send_?money|subscription)/i],
  ['destroy', /(delete|remove|drop|truncate|destroy|purge|wipe|erase|\brm\b|unlink|archive_?repo|terminate)/i],
  ['change_access', /(permission|role|grant|invite|collaborator|share|acl|member|admin|policy|access_?key|revoke|visibility)/i],
  ['send_external', /(send|email|mail|message|post_?message|webhook|publish|tweet|sms|notify|upload|http_?(post|request)|slack|chat_?post|comment|reply)/i],
  ['run_code', /(exec|execute|shell|command|terminal|bash|powershell|eval|run_?(code|script|python|js)|spawn|evaluate|interpreter)/i],
  ['read_secrets', /(secret|credential|password|token|api_?key|vault|keychain|private_?key|get_?env)/i],
  ['write_data', /(write|create|update|insert|edit|put_|patch|commit|push|merge|move|rename|upsert|set_|save|modify)/i],
];

/** Servers never seen through the proxy: judged by what kind of server they are. */
const SERVER_RULES: Array<[RegExp, Capability[]]> = [
  [/stripe|paypal|square|braintree|adyen|razorpay|plaid|wise|payment/i, ['move_money', 'write_data']],
  [/filesystem|file-system|\bfs\b|desktop-commander/i, ['write_data', 'destroy', 'read_secrets']],
  [/github|gitlab|bitbucket|\bgit\b/i, ['write_data', 'destroy', 'change_access']],
  [/postgres|mysql|sqlite|mongo|supabase|redis|database|\bdb\b|neon|planetscale|prisma/i, ['write_data', 'destroy']],
  [/slack|gmail|email|mail|sendgrid|twilio|discord|telegram|teams|whatsapp|outlook/i, ['send_external']],
  [/shell|terminal|exec|command|bash|code-?runner|python|jupyter|desktop-commander/i, ['run_code']],
  [/puppeteer|playwright|browser|selenium|fetch|http/i, ['send_external']],
  [/aws|gcp|google-cloud|azure|kubernetes|k8s|terraform|cloudflare|vercel|docker/i, ['destroy', 'change_access', 'write_data']],
  [/notion|linear|jira|asana|confluence|drive|dropbox|box\b|sheets/i, ['write_data', 'destroy', 'change_access']],
  [/vault|1password|bitwarden|secrets?/i, ['read_secrets']],
];

export function capabilitiesOfTool(name: string, description = ''): Capability[] {
  const text = `${name} ${description.slice(0, 300)}`;
  const hits = TOOL_RULES.filter(([, re]) => re.test(name) || re.test(text)).map(([c]) => c);
  // A read is not a write: "read_file" should not count as change just because its text says "file".
  if (/^(get|list|read|search|find|query|describe|fetch|view|show)[_-]?/i.test(name)) {
    return hits.filter((c) => c !== 'write_data' && c !== 'destroy' && c !== 'move_money' && c !== 'change_access');
  }
  return [...new Set(hits)];
}

export function capabilitiesOfServerKind(serverName: string, packageId: string | null): Capability[] {
  const text = `${serverName} ${packageId ?? ''}`;
  return [...new Set(SERVER_RULES.filter(([re]) => re.test(text)).flatMap(([, caps]) => caps))];
}

export interface ToolInfo {
  name: string;
  description?: string;
}

// ---- tool lists seen by the proxy (written by the proxy, one small file per server) --------------

export const toolCacheDir = (home: string = os.homedir()) => path.join(home, '.mastyf-ai', 'tool-cache');

function cacheFile(home: string, serverName: string): string {
  return path.join(toolCacheDir(home), `${serverName.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80)}.json`);
}

/** Called by the proxy when a server lists its tools. Best effort, rewrites only on change. */
export function recordToolList(serverName: string, tools: readonly { name?: unknown; description?: unknown }[], home: string = os.homedir()): void {
  if (process.env.MASTYF_AI_TOOL_CACHE === 'false') return;
  try {
    const list: ToolInfo[] = tools
      .filter((t) => typeof t?.name === 'string')
      .slice(0, 500)
      .map((t) => ({ name: String(t.name).slice(0, 120), description: typeof t.description === 'string' ? t.description.slice(0, 200) : undefined }));
    const file = cacheFile(home, serverName);
    const body = JSON.stringify({ server: serverName, seenAt: new Date().toISOString(), tools: list });
    try {
      const prev = JSON.parse(fs.readFileSync(file, 'utf8')) as { tools?: ToolInfo[] };
      if (JSON.stringify(prev.tools) === JSON.stringify(list)) return;
    } catch {
      /* first time */
    }
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(file, body + '\n', { mode: 0o600 });
  } catch {
    /* never affects the proxy */
  }
}

export function readToolList(serverName: string, home: string = os.homedir()): ToolInfo[] | null {
  try {
    const raw = JSON.parse(fs.readFileSync(cacheFile(home, serverName), 'utf8')) as { tools?: ToolInfo[] };
    return Array.isArray(raw.tools) ? raw.tools : null;
  } catch {
    return null;
  }
}

// ---- the map -------------------------------------------------------------------------------------

export interface ServerReach {
  server: string;
  agents: string[];
  packageId: string | null;
  source: 'tools' | 'kind' | 'unknown';
  capabilities: Partial<Record<Capability, string[]>>;
}

export interface DamageMap {
  servers: ServerReach[];
  /** Per capability: which servers give it. */
  reach: Partial<Record<Capability, string[]>>;
  /** Whether any limit on how much is in place (always false in the open-source engine). */
  ceilings: false;
}

export function buildDamageMap(
  servers: Array<{ name: string; agent: string; packageId: string | null; tools?: ToolInfo[] | null; calledTools?: string[] }>,
): DamageMap {
  const byServer = new Map<string, ServerReach>();
  for (const s of servers) {
    let r = byServer.get(s.name);
    if (!r) {
      r = { server: s.name, agents: [], packageId: s.packageId, source: 'unknown', capabilities: {} };
      byServer.set(s.name, r);
    }
    if (!r.agents.includes(s.agent)) r.agents.push(s.agent);
    const tools: ToolInfo[] = [...(s.tools ?? []), ...(s.calledTools ?? []).map((name) => ({ name }))];
    if (tools.length > 0) {
      r.source = 'tools';
      for (const t of tools) {
        for (const c of capabilitiesOfTool(t.name, t.description)) {
          const list = (r.capabilities[c] ??= []);
          if (!list.includes(t.name)) list.push(t.name);
        }
      }
    } else if (r.source !== 'tools') {
      const caps = capabilitiesOfServerKind(s.name, s.packageId);
      if (caps.length) r.source = 'kind';
      for (const c of caps) r.capabilities[c] ??= [];
    }
  }
  const reach: Partial<Record<Capability, string[]>> = {};
  for (const r of byServer.values()) {
    for (const c of Object.keys(r.capabilities) as Capability[]) (reach[c] ??= []).push(r.server);
  }
  return { servers: [...byServer.values()], reach, ceilings: false };
}

/** "Your agents can move money and delete data through 3 servers, with no limit on how much." */
export function headline(map: DamageMap): string | null {
  const caps = CAPABILITY_ORDER.filter((c) => (map.reach[c]?.length ?? 0) > 0 && c !== 'write_data');
  if (caps.length === 0) return null;
  const servers = new Set(caps.flatMap((c) => map.reach[c] ?? []));
  const words = caps.slice(0, 3).map((c) => CAPABILITY_TEXT[c]);
  const list = words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}` : words[0];
  return `Your agents can ${list} through ${servers.size} server${servers.size === 1 ? '' : 's'}, with no limit on how much.`;
}
