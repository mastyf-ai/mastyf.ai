/**
 * Compliance evidence for a whole workspace, from what mastyf.ai already holds: the decision log every
 * connected machine uploads, the machines themselves, the workspace policy, and the signed Foresight-L
 * receipts (verified through the API with the workspace's own key). Nothing new is collected.
 */
import { sql } from 'drizzle-orm';
import { load } from 'js-yaml';
import { getDb } from '@/lib/db';
import { rowsOf } from '@/lib/dashboard-shared';
import { retentionDays } from '@/lib/activity/event-batch';
import { foresightApiUrl, revealForesightKey } from '@/lib/foresight/accounts';
import type { ComplianceEvidence } from './types';
import { locationCheck } from './location';

type Rule = { name?: string; action?: string; enabled?: boolean };

function policyCounts(yaml: string | null): ComplianceEvidence['policy'] {
  if (!yaml) return { path: null, rules: 0, blockingRules: 0, reviewRules: 0 };
  try {
    const raw = load(yaml) as { policy?: { rules?: Rule[] }; rules?: Rule[] } | null;
    const rules = (raw?.policy?.rules ?? raw?.rules ?? []).filter((r) => r && r.enabled !== false);
    const action = (r: Rule) => String(r.action ?? 'block').toLowerCase();
    return {
      path: 'workspace policy',
      rules: rules.length,
      blockingRules: rules.filter((r) => ['block', 'deny'].includes(action(r))).length,
      reviewRules: rules.filter((r) => ['review', 'hold', 'approve', 'require_approval', 'escalate'].includes(action(r))).length,
    };
  } catch {
    return { path: 'workspace policy', rules: 0, blockingRules: 0, reviewRules: 0 };
  }
}

/** The workspace's signed Foresight-L receipts, verified by the API against its signing key. */
export async function foresightReceipts(ownerId: string, fetchImpl: typeof fetch = fetch): Promise<ComplianceEvidence['receipts']['signed']> {
  const none = { source: 'Foresight-L (signed by Mastyf)', present: false, receipts: 0, chains: 0, valid: false };
  const key = await revealForesightKey(ownerId).catch(() => null);
  if (!key) return none;
  try {
    const res = await fetchImpl(`${foresightApiUrl()}/v1/receipts/verify`, { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) return { ...none, error: `the receipt service answered ${res.status}` };
    const v = (await res.json()) as { ok: boolean; receipts: number; error: string | null };
    return { ...none, present: v.receipts > 0, receipts: v.receipts, chains: v.receipts > 0 ? 1 : 0, valid: v.ok, error: v.error ?? undefined };
  } catch {
    return { ...none, error: 'the receipt service could not be reached' };
  }
}

export async function workspaceEvidence(opts: {
  ownerId: string;
  name: string;
  tier: 'free' | 'paid';
  policyYaml: string | null;
  now?: Date;
  fetchImpl?: typeof fetch;
  databaseUrl?: string;
}): Promise<ComplianceEvidence> {
  const db = getDb();
  const now = opts.now ?? new Date();
  const keep = retentionDays(opts.tier);
  const [log] = rowsOf<{ total: unknown; blocked: unknown; flagged: unknown; oldest: string | Date | null; newest: string | Date | null; servers: unknown }>(
    await db.execute(sql`
      SELECT count(*) AS total,
             count(*) FILTER (WHERE verdict = 'block') AS blocked,
             count(*) FILTER (WHERE verdict IN ('flag', 'held')) AS flagged,
             min(occurred_at) AS oldest, max(occurred_at) AS newest,
             count(DISTINCT server) AS servers
      FROM activity_events WHERE owner_id = ${opts.ownerId}
    `),
  );
  const blocks = rowsOf<{ occurred_at: string | Date; server: string; tool: string; rule: string | null }>(
    await db.execute(sql`
      SELECT occurred_at, server, tool, rule FROM activity_events
      WHERE owner_id = ${opts.ownerId} AND verdict = 'block' AND occurred_at >= ${new Date(now.getTime() - 30 * 86_400_000).toISOString()}
      ORDER BY occurred_at DESC LIMIT 25
    `),
  );
  const [machines] = rowsOf<{ n: unknown }>(
    await db.execute(sql`SELECT count(*) AS n FROM mastyf_ai_fleet_instances WHERE org_id = ${opts.ownerId}`).catch(() => [{ n: 0 }]),
  );
  const n = (v: unknown) => Number(v ?? 0) || 0;
  const iso = (v: string | Date | null) => (v ? new Date(v).toISOString() : null);
  const total = n(log?.total);
  const oldest = iso(log?.oldest ?? null);
  const newest = iso(log?.newest ?? null);
  const policy = policyCounts(opts.policyYaml);
  let host: string | null = null;
  try {
    host = new URL(opts.databaseUrl ?? process.env.DATABASE_URL ?? '').hostname || null;
  } catch {
    host = null;
  }
  return {
    generatedAt: now.toISOString(),
    scope: { kind: 'workspace', label: opts.name, machines: n(machines?.n) },
    log: {
      available: total > 0,
      total,
      blocked: n(log?.blocked),
      flagged: n(log?.flagged),
      oldest,
      newest,
      spanDays: oldest && newest ? Math.floor((Date.parse(newest) - Date.parse(oldest)) / 86_400_000) : 0,
    },
    retentionDays: keep,
    policy,
    humanReview: { flagged: n(log?.flagged), reviewRulesConfigured: policy.reviewRules > 0 },
    redaction: { secretsRedacted: true, encryptedAtRest: null },
    receipts: {
      signed: await foresightReceipts(opts.ownerId, opts.fetchImpl),
      // Shield's ledger stays on each machine: the CLI pack (or Shield's Compliance item) verifies it.
      shield: { present: false, entries: 0, valid: false },
    },
    inventory: { servers: n(log?.servers), protected: n(log?.servers), published: 0 },
    recentBlocks: blocks.map((b) => ({ at: new Date(b.occurred_at).toISOString(), server: b.server, tool: b.tool, rule: b.rule })),
    clock: null,
    location: locationCheck({ storedAt: 'mastyf.ai workspace', host, timezone: 'UTC' }),
  };
}
