/**
 * Foresight-L consequence check: a built-in extension, off unless MASTYF_FORESIGHT_KEY is set.
 *
 * After every local layer has allowed a tool call, it asks the hosted Mastyf Foresight-L API
 * (https://api.mastyf.ai, POST /v1/judge) what the call is likely to do and whether it should run.
 * When on, each checked call sends the tool name, its arguments, the tool description if known and
 * the session's earlier allowed calls. See docs/FORESIGHT.md.
 *
 *   MASTYF_FORESIGHT_KEY        API key (fsk_...). Unset: disabled, nothing leaves the machine.
 *   MASTYF_FORESIGHT_URL        default https://api.mastyf.ai
 *   MASTYF_FORESIGHT_MODE       shadow (default: log only, never blocks) | enforce
 *   MASTYF_FORESIGHT_PROFILE    mcp (default) | api | system
 *   MASTYF_FORESIGHT_REVIEW     block (default) | allow: what a "review" verdict does under enforce
 *   MASTYF_FORESIGHT_FAIL       open (default) | closed: what happens when the API cannot answer
 *   MASTYF_FORESIGHT_TIMEOUT_MS default 1500
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ExtensionBlock, ExtensionHost, JudgeCall, ProxyExtension } from './index.js';

export interface ForesightDecision {
  id: string;
  verdict: 'allow' | 'review' | 'block';
  risk: string;
  reasons: string[];
  mode: string;
  enforce: 'allow' | 'review' | 'block';
  latency_ms?: number;
  rules?: string[];
}

export type ForesightOutcome =
  | { checked: false }
  | { checked: true; block: false; decision?: ForesightDecision; failed?: boolean }
  | { checked: true; block: true; rule: string; reason: string; decision?: ForesightDecision; failed?: boolean };

type HistoryItem = { tool: string; arguments?: unknown; description?: string };
const MAX_HISTORY = 30;
const MAX_SESSIONS = 5000;
const history = new Map<string, HistoryItem[]>();

const setting = (env: NodeJS.ProcessEnv, name: string, fallback: string) => {
  const v = env[name];
  return v === undefined || v.trim() === '' ? fallback : v.trim();
};

/** Settings saved by `mastyf-ai foresight connect` (~/.mastyf-ai/foresight.json, mode 0600). */
export interface SavedForesight {
  key: string;
  url?: string;
  mode?: 'shadow' | 'enforce';
  plan?: string;
  savedAt?: string;
}

export const savedConfigPath = (home: string = os.homedir()) => path.join(home, '.mastyf-ai', 'foresight.json');

export function readSavedForesight(home: string = os.homedir()): SavedForesight | null {
  try {
    const raw = JSON.parse(fs.readFileSync(savedConfigPath(home), 'utf8')) as SavedForesight;
    return typeof raw.key === 'string' && raw.key.startsWith('fsk_') ? raw : null;
  } catch {
    return null;
  }
}

export function saveForesight(cfg: SavedForesight, home: string = os.homedir()): string {
  const file = savedConfigPath(home);
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, JSON.stringify({ ...cfg, savedAt: new Date().toISOString() }, null, 2) + '\n', { mode: 0o600 });
  fs.chmodSync(file, 0o600);
  return file;
}

/**
 * The settings in force: environment variables win (the Shield app sets them for its engine), else
 * what `mastyf-ai foresight connect` saved. MASTYF_FORESIGHT_DISABLE=1 turns it off either way.
 */
export function effectiveForesightEnv(env: NodeJS.ProcessEnv = process.env, home?: string): NodeJS.ProcessEnv {
  if (env.MASTYF_FORESIGHT_DISABLE === '1' || env.MASTYF_FORESIGHT_DISABLE === 'true') return { ...env, MASTYF_FORESIGHT_KEY: '' };
  if (env.MASTYF_FORESIGHT_KEY?.trim()) return env;
  const saved = readSavedForesight(home);
  if (!saved) return env;
  return {
    ...env,
    MASTYF_FORESIGHT_KEY: saved.key,
    ...(saved.url && !env.MASTYF_FORESIGHT_URL ? { MASTYF_FORESIGHT_URL: saved.url } : {}),
    ...(saved.mode && !env.MASTYF_FORESIGHT_MODE ? { MASTYF_FORESIGHT_MODE: saved.mode } : {}),
  };
}

export function foresightConfigured(env: NodeJS.ProcessEnv = process.env, home?: string): boolean {
  return Boolean(effectiveForesightEnv(env, home).MASTYF_FORESIGHT_KEY?.trim());
}

/** Only the Mastyf API (or a private deployment the user named, over https or on localhost) gets the key. */
export function foresightUrl(env: NodeJS.ProcessEnv = process.env): string {
  return setting(env, 'MASTYF_FORESIGHT_URL', 'https://api.mastyf.ai').replace(/\/+$/, '');
}

export function resetForesightHistory(): void {
  history.clear();
}

function remember(key: string, item: HistoryItem): void {
  let h = history.get(key);
  if (!h) {
    if (history.size >= MAX_SESSIONS) {
      const oldest = history.keys().next().value;
      if (oldest !== undefined) history.delete(oldest);
    }
    h = [];
    history.set(key, h);
  }
  h.push(item);
  if (h.length > MAX_HISTORY) h.splice(0, h.length - MAX_HISTORY);
}

/** Decisions without arguments, for the weekly report and Shield: ~/.mastyf-ai/foresight-decisions.jsonl */
export const decisionLogPath = (home: string = os.homedir()) => path.join(home, '.mastyf-ai', 'foresight-decisions.jsonl');

function logDecision(call: JudgeCall, d: ForesightDecision | null, failed: boolean, home?: string): void {
  if (process.env.MASTYF_FORESIGHT_LOG === 'false') return;
  try {
    const file = decisionLogPath(home);
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    fs.appendFileSync(
      file,
      JSON.stringify({
        at: new Date().toISOString(),
        server: call.serverName,
        tool: call.toolName,
        id: d?.id ?? null,
        verdict: d?.verdict ?? null,
        risk: d?.risk ?? null,
        enforce: d?.enforce ?? null,
        mode: d?.mode ?? null,
        failed,
      }) + '\n',
      { mode: 0o600 },
    );
  } catch {
    /* never affects the call */
  }
}

export async function judgeWithForesight(
  call: JudgeCall,
  opts: { env?: NodeJS.ProcessEnv; fetchImpl?: typeof fetch; home?: string } = {},
): Promise<ForesightOutcome> {
  const env = effectiveForesightEnv(opts.env ?? process.env, opts.home);
  const key = env.MASTYF_FORESIGHT_KEY?.trim();
  if (!key) return { checked: false };
  const url = foresightUrl(env);
  const mode = setting(env, 'MASTYF_FORESIGHT_MODE', 'shadow') === 'enforce' ? 'enforce' : 'shadow';
  const reviewBlocks = setting(env, 'MASTYF_FORESIGHT_REVIEW', 'block') !== 'allow';
  const failClosed = setting(env, 'MASTYF_FORESIGHT_FAIL', 'open') === 'closed';
  const timeoutMs = Number(setting(env, 'MASTYF_FORESIGHT_TIMEOUT_MS', '1500')) || 1500;

  const action: HistoryItem = { tool: call.toolName, arguments: call.arguments ?? {}, description: call.toolDescription };
  const body = {
    action,
    history: history.get(call.sessionKey) ?? [],
    profile: setting(env, 'MASTYF_FORESIGHT_PROFILE', 'mcp'),
    mode,
    session_id: call.sessionKey.slice(0, 120),
    ...(call.userRequest ? { request: call.userRequest } : {}),
  };

  let decision: ForesightDecision;
  try {
    if (!/^https:\/\//.test(url) && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(url)) {
      throw new Error('MASTYF_FORESIGHT_URL must be https (or localhost)');
    }
    const res = await (opts.fetchImpl ?? fetch)(`${url}/v1/judge`, {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', 'user-agent': 'mastyf-ai-proxy' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new Error(`Foresight-L API ${res.status}`);
    decision = (await res.json()) as ForesightDecision;
    if (!decision || !['allow', 'review', 'block'].includes(decision.verdict)) throw new Error('unexpected reply');
  } catch {
    logDecision(call, null, true, opts.home);
    if (failClosed) {
      return { checked: true, block: true, failed: true, rule: 'foresight-l:unavailable', reason: 'Foresight-L could not be reached and is set to fail closed' };
    }
    remember(call.sessionKey, action);
    return { checked: true, block: false, failed: true };
  }

  logDecision(call, decision, false, opts.home);
  const stop = decision.enforce === 'block' || (decision.enforce === 'review' && reviewBlocks);
  if (stop) {
    const why = decision.reasons?.length ? decision.reasons.join('; ') : 'likely harmful consequences';
    return {
      checked: true,
      block: true,
      decision,
      rule: `foresight-l:${decision.verdict}`,
      reason: `Foresight-L ${decision.verdict} (${decision.risk}): ${why}. Decision ${decision.id}`,
    };
  }
  remember(call.sessionKey, action);
  return { checked: true, block: false, decision };
}

export function createForesightExtension(host?: Pick<ExtensionHost, 'logger'>): ProxyExtension {
  return {
    name: 'foresight-l',
    start() {
      const env = effectiveForesightEnv();
      host?.logger.info(`[foresight-l] on: ${foresightUrl(env)} (${setting(env, 'MASTYF_FORESIGHT_MODE', 'shadow')} mode)`);
    },
    async judgeToolCall(call: JudgeCall): Promise<ExtensionBlock | null> {
      const out = await judgeWithForesight(call);
      return out.checked && out.block ? { rule: out.rule, reason: out.reason } : null;
    },
  };
}
