/**
 * The open-source CLI's link to mastyf.ai for the optional cloud features (Certified lookups,
 * shadow verdicts, funnel stages). Uses the key `connect --key` / `login` saved, and honours the same
 * switch as activity uploads: MASTYF_AI_ACTIVITY_UPLOAD=false sends nothing that needs a key.
 * Public lookups (Certified) need no key; MASTYF_AI_OFFLINE=true turns every network call off.
 */
import os from 'node:os';
import { resolveActivitySink } from '../telemetry/activity-uploader.js';

export const DEFAULT_SITE = 'https://www.mastyf.ai';

export interface CloudLink {
  baseUrl: string;
  key: string | null;
  instanceId: string | null;
  offline: boolean;
}

export function cloudLink(env: NodeJS.ProcessEnv = process.env, home: string = os.homedir()): CloudLink {
  const offline = env.MASTYF_AI_OFFLINE === 'true' || env.MASTYF_AI_OFFLINE === '1';
  const sink = resolveActivitySink(env, home);
  const baseUrl = (sink?.baseUrl || env.MASTYF_AI_CONTROL_PLANE_URL || DEFAULT_SITE).trim().replace(/\/+$/, '');
  return { baseUrl, key: sink?.key ?? null, instanceId: sink?.instanceId ?? null, offline };
}

/** The site's own https origin (or localhost while developing): the only place a key may go. */
export function isTrustedBase(url: string): boolean {
  try {
    const u = new URL(url);
    if (u.protocol === 'https:') return /(^|\.)mastyf\.ai$/.test(u.hostname) || process.env.MASTYF_AI_TRUST_CUSTOM_CLOUD === 'true';
    return u.protocol === 'http:' && (u.hostname === '127.0.0.1' || u.hostname === 'localhost');
  } catch {
    return false;
  }
}

export type CloudResponse<T> = { ok: true; status: number; body: T } | { ok: false; status: number; error: string };

export async function cloudFetch<T>(
  link: CloudLink,
  pathname: string,
  init: { method?: string; body?: unknown; auth?: boolean; timeoutMs?: number; fetchImpl?: typeof fetch } = {},
): Promise<CloudResponse<T>> {
  if (link.offline) return { ok: false, status: 0, error: 'offline (MASTYF_AI_OFFLINE is set)' };
  const headers: Record<string, string> = { accept: 'application/json' };
  if (init.body !== undefined) headers['content-type'] = 'application/json';
  if (init.auth) {
    if (!link.key) return { ok: false, status: 0, error: 'not linked to mastyf.ai (run: mastyf-ai login --key <key>)' };
    if (!isTrustedBase(link.baseUrl)) return { ok: false, status: 0, error: `refusing to send your key to ${link.baseUrl}` };
    headers.authorization = `Bearer ${link.key}`;
  }
  try {
    const res = await (init.fetchImpl ?? fetch)(`${link.baseUrl}${pathname}`, {
      method: init.method ?? (init.body !== undefined ? 'POST' : 'GET'),
      headers,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(init.timeoutMs ?? 10_000),
    });
    const text = await res.text();
    let body: unknown = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = null;
    }
    if (!res.ok) {
      const error = (body as { error?: unknown } | null)?.error;
      return { ok: false, status: res.status, error: typeof error === 'string' ? error : `HTTP ${res.status}` };
    }
    return { ok: true, status: res.status, body: body as T };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, status: 0, error: /timeout|abort/i.test(msg) ? 'mastyf.ai did not answer in time' : 'could not reach mastyf.ai' };
  }
}

export type ClientStage = 'connected' | 'certified_check' | 'damage_map' | 'weekly_report' | 'compliance_pack' | 'ci_check' | 'shield_handoff';

/**
 * Tells the site this machine reached a funnel stage, once, best effort. Only when the machine is
 * linked and uploads are on; MASTYF_AI_FUNNEL=false turns just this off. Carries no content.
 */
export async function reportStage(stage: ClientStage, opts: { env?: NodeJS.ProcessEnv; home?: string; fetchImpl?: typeof fetch } = {}): Promise<boolean> {
  const env = opts.env ?? process.env;
  if (env.MASTYF_AI_FUNNEL === 'false') return false;
  const link = cloudLink(env, opts.home);
  if (!link.key) return false;
  const r = await cloudFetch(link, '/api/v1/funnel', {
    body: { stage, instanceId: link.instanceId },
    auth: true,
    timeoutMs: 4000,
    fetchImpl: opts.fetchImpl,
  });
  return r.ok;
}
