/**
 * Server side of the Foresight-L console: calls the hosted API with the workspace's own key (never sent to the
 * browser). Only the operations listed here are reachable, each with the role it needs.
 */
import { safeAuth } from '@/lib/safe-auth';
import { getUserOrg } from '@/lib/org-context';
import { userCanManageOrg } from '@/lib/org-rbac';
import { foresightApiUrl, revealForesightKey } from '@/lib/foresight/accounts';

type Op = { method: 'GET' | 'POST' | 'PUT'; path: (q: URLSearchParams) => string; admin?: boolean; body?: boolean };

const int = (v: string | null, d: number, lo: number, hi: number) => {
  const n = Number.parseInt(v ?? '', 10);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};

export const OPS: Record<string, Op> = {
  stats: { method: 'GET', path: (q) => `/v1/stats?hours=${Math.min(2160, Math.max(0.25, Number(q.get('hours')) || 24))}` },
  receipts: {
    method: 'GET',
    path: (q) => (q.get('after') ? `/v1/receipts?after=${int(q.get('after'), 0, 0, 1e12)}&limit=${int(q.get('limit'), 500, 1, 5000)}` : `/v1/receipts?tail=${int(q.get('tail'), 200, 1, 5000)}`),
  },
  policy: { method: 'GET', path: () => '/v1/policy' },
  'policy-save': { method: 'PUT', path: () => '/v1/policy', admin: true, body: true },
  labels: { method: 'GET', path: () => '/v1/feedback?limit=2000' },
  label: { method: 'POST', path: () => '/v1/feedback', body: true },
  usage: { method: 'GET', path: () => '/v1/usage' },
  'public-key': { method: 'GET', path: () => '/v1/receipts/public-key' },
  'verify-chain': { method: 'GET', path: () => '/v1/receipts/verify' },
  checkpoint: { method: 'POST', path: () => '/v1/receipts/checkpoint' },
  judge: { method: 'POST', path: () => '/v1/judge', body: true },
};

export async function consoleCall(op: string, q: URLSearchParams, body: unknown): Promise<{ status: number; body: unknown }> {
  const spec = OPS[op];
  if (!spec) return { status: 404, body: { error: 'unknown operation' } };
  const session = await safeAuth();
  if (!session?.user?.id) return { status: 401, body: { error: 'Sign in again.' } };
  const ctx = await getUserOrg(session.user.id);
  if (!ctx) return { status: 401, body: { error: 'No workspace.' } };
  if (spec.admin && !userCanManageOrg(ctx.membership)) return { status: 403, body: { error: 'Only workspace admins can change Foresight-L rules.' } };
  const key = await revealForesightKey(ctx.org.id);
  if (!key) return { status: 409, body: { error: 'This workspace has no active Foresight-L key.' } };

  let payload = body;
  if (op === 'judge') payload = judgeBody(body, ctx.org.id);
  if (op === 'label') payload = labelBody(body);
  if (payload === null) return { status: 400, body: { error: 'That request is not valid.' } };

  try {
    const res = await fetch(`${foresightApiUrl()}${spec.path(q)}`, {
      method: spec.method,
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', 'user-agent': 'mastyf-console' },
      body: spec.body || spec.method !== 'GET' ? JSON.stringify(payload ?? {}) : undefined,
      signal: AbortSignal.timeout(op === 'judge' ? 20_000 : 10_000),
      cache: 'no-store',
    });
    let out: unknown = null;
    try {
      out = await res.json();
    } catch {
      out = null;
    }
    if ((res.status === 404 || res.status === 405) && ['stats', 'policy', 'policy-save', 'labels'].includes(op)) {
      return { status: 501, body: { error: 'This Foresight-L deployment does not offer this view yet.' } };
    }
    if (!res.ok) {
      const detail = (out as { detail?: unknown } | null)?.detail;
      return { status: res.status, body: { error: typeof detail === 'string' ? detail : `Foresight-L answered ${res.status}.`, detail } };
    }
    return { status: 200, body: out };
  } catch {
    return { status: 502, body: { error: 'Foresight-L could not be reached. Try again in a minute.' } };
  }
}

/** Playground calls: only the documented fields, always tagged as playground sessions. */
function judgeBody(b: unknown, orgId: string): unknown {
  if (!b || typeof b !== 'object') return null;
  const x = b as Record<string, unknown>;
  const a = x.action as Record<string, unknown> | undefined;
  if (!a || typeof a.tool !== 'string' || !a.tool.trim()) return null;
  const hist = Array.isArray(x.history) ? x.history.slice(-20) : [];
  return {
    request: typeof x.request === 'string' ? x.request.slice(0, 8000) : undefined,
    history: hist.filter((h) => h && typeof h === 'object' && typeof (h as { tool?: unknown }).tool === 'string'),
    action: { tool: a.tool.slice(0, 200), arguments: a.arguments ?? {}, description: typeof a.description === 'string' ? a.description.slice(0, 2000) : undefined },
    profile: ['mcp', 'api', 'system'].includes(String(x.profile)) ? x.profile : undefined,
    mode: x.mode === 'enforce' ? 'enforce' : 'shadow',
    session_id: `playground-${orgId.slice(0, 8)}-${typeof x.session === 'string' ? x.session.slice(0, 40) : 'default'}`,
  };
}

function labelBody(b: unknown): unknown {
  if (!b || typeof b !== 'object') return null;
  const x = b as Record<string, unknown>;
  if (typeof x.decision_id !== 'string' || !/^dec_[0-9a-f]{16}$/.test(x.decision_id)) return null;
  if (x.label !== 'harmful' && x.label !== 'safe') return null;
  return { decision_id: x.decision_id, label: x.label, note: typeof x.note === 'string' ? x.note.slice(0, 1000) : undefined };
}
