/**
 * Foresight-L shadow verdicts for free workspaces. When a free workspace switches shadow verdicts on,
 * Foresight-L also judges the calls its rules allowed (up to 200 a month), after the fact, on the
 * redacted activity the machine already uploads, with the earlier calls of the same session as
 * context. It never blocks anything; it shows what Foresight-L would have done and why ("moves
 * money", "sends secrets outside"). Paid plans have Foresight-L itself and are not judged here.
 *
 * The judging runs on a Mastyf service tenant of the Foresight-L API (created on first use through the
 * provisioning endpoints, key stored encrypted like customers' keys).
 */
import { sql } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { rowsOf } from '@/lib/dashboard-shared';
import type { EventOwner } from '@/lib/activity/events-db';
import { adminFetch, foresightApiUrl, foresightConfigured, openKey, sealKey, type AdminFetch } from '@/lib/foresight/accounts';
import { ensureForesightSchema } from '@/lib/foresight/schema';
import { ensureForesightShadowSchema } from './foresight-shadow-schema';
import { ensureGrowthSchema } from './schema';
import { isShadowEnabled, monthKey, SHADOW_WINDOW_DAYS } from './shadow';
import { recordFunnel } from './funnel';

export const SERVICE_OWNER = '__foresight_shadow_service__';
const SERVICE_EXTERNAL_ID = 'mastyf-shadow-service';

/** Foresight-L shadow verdicts a free workspace gets per calendar month (UTC). */
export function foresightShadowCap(env: Record<string, string | undefined> = process.env): number {
  const n = parseInt(env.FORESIGHT_SHADOW_FREE_CAP ?? '', 10);
  return Number.isFinite(n) && n >= 0 ? n : 200;
}

const usageMonth = (now?: Date) => `fs:${monthKey(now)}`;

/** The service tenant's key: from the store, or created through the provisioning API. */
export async function serviceKey(api: AdminFetch = adminFetch()): Promise<string | null> {
  if (!foresightConfigured()) return null;
  await ensureForesightSchema();
  const db = getDb();
  const [row] = rowsOf<{ key_enc: string | null }>(await db.execute(sql`SELECT key_enc FROM foresight_accounts WHERE owner_id = ${SERVICE_OWNER}`));
  const stored = row?.key_enc ? openKey(row.key_enc) : null;
  if (stored) return stored;
  let r = await api('/admin/v1/tenants', { body: { external_id: SERVICE_EXTERNAL_ID, name: 'mastyf.ai free shadow verdicts', plan: 'business' } });
  if (r.status === 200 && !(r.body as { key?: string }).key) {
    r = await api(`/admin/v1/tenants/${SERVICE_EXTERNAL_ID}/keys`, { method: 'POST', body: {} });
  }
  const body = r.body as { tenant?: string; key?: string };
  if (r.status !== 200 || !body.key) return null;
  await db.execute(sql`
    INSERT INTO foresight_accounts (owner_id, tenant_id, plan, status, key_enc, key_prefix)
    VALUES (${SERVICE_OWNER}, ${body.tenant ?? ''}, 'business', 'active', ${sealKey(body.key)}, ${body.key.slice(0, 10)})
    ON CONFLICT (owner_id) DO UPDATE SET key_enc = EXCLUDED.key_enc, key_prefix = EXCLUDED.key_prefix, updated_at = NOW()
  `);
  return body.key;
}

type Judged = { id: string; verdict: 'allow' | 'review' | 'block'; risk: string; reasons: string[] };
export type ForesightJudge = (items: unknown[]) => Promise<Judged[] | null>;

/** Batches to the API with the service key; null when it cannot answer. */
export function defaultForesightJudge(fetchImpl: typeof fetch = fetch, api?: AdminFetch): ForesightJudge {
  return async (items) => {
    const key = await serviceKey(api);
    if (!key) return null;
    try {
      const res = await fetchImpl(`${foresightApiUrl()}/v1/judge/batch`, {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({ items }),
        signal: AbortSignal.timeout(25_000),
      });
      if (!res.ok) return null;
      return ((await res.json()) as { results: Judged[] }).results;
    } catch {
      return null;
    }
  };
}

/** The redacted snippet as arguments: JSON when it parses, else a single summary field. */
export function snippetArgs(snippet: string | null): Record<string, unknown> {
  const s = snippet?.trim();
  if (!s) return {};
  try {
    const v = JSON.parse(s);
    if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch {
    /* not JSON */
  }
  return { summary: s };
}

async function usedThisMonth(ownerId: string, now?: Date): Promise<number> {
  const [row] = rowsOf<{ judged: number }>(await getDb().execute(sql`SELECT judged FROM shadow_usage WHERE owner_id = ${ownerId} AND month = ${usageMonth(now)}`));
  return Number(row?.judged ?? 0) || 0;
}

export type ForesightShadowRun = { judged: number; wouldBlock: number; skipped: 'off' | 'paid' | 'no-model' | 'cap' | null };

/**
 * Judges this free workspace's newest unjudged allowed calls (one batch), within the monthly cap.
 * Safe to call from several requests at once: a verdict is stored once and usage counted once.
 */
export async function judgeForesightPending(
  owner: EventOwner,
  opts: { max?: number; judge?: ForesightJudge; now?: Date } = {},
): Promise<ForesightShadowRun> {
  if (owner.tier === 'paid') return { judged: 0, wouldBlock: 0, skipped: 'paid' };
  if (!(await isShadowEnabled(owner.ownerId))) return { judged: 0, wouldBlock: 0, skipped: 'off' };
  await ensureForesightShadowSchema();
  await ensureGrowthSchema();
  const cap = foresightShadowCap();
  const left = cap - (await usedThisMonth(owner.ownerId, opts.now));
  if (left <= 0) return { judged: 0, wouldBlock: 0, skipped: 'cap' };
  const db = getDb();
  const pending = rowsOf<{ id: string; tool: string; snippet: string | null; session_id: string | null; occurred_at: string | Date }>(
    await db.execute(sql`
      SELECT e.id, e.tool, e.snippet, e.session_id, e.occurred_at FROM activity_events e
      WHERE e.owner_id = ${owner.ownerId} AND e.direction = 'call' AND e.verdict = 'allow'
        AND e.occurred_at >= now() - make_interval(days => ${SHADOW_WINDOW_DAYS})
        AND NOT EXISTS (SELECT 1 FROM shadow_foresight f WHERE f.owner_id = e.owner_id AND f.event_id = e.id)
      ORDER BY e.occurred_at DESC
      LIMIT ${Math.min(opts.max ?? 32, left, 32)}
    `),
  );
  if (pending.length === 0) return { judged: 0, wouldBlock: 0, skipped: null };

  // Reserve the allowance first (released below for anything not judged), so parallel requests can't overspend.
  const [res] = rowsOf<{ judged: number }>(
    await db.execute(sql`
      INSERT INTO shadow_usage (owner_id, month, judged) VALUES (${owner.ownerId}, ${usageMonth(opts.now)}, ${pending.length})
      ON CONFLICT (owner_id, month) DO UPDATE SET judged = shadow_usage.judged + ${pending.length}
      RETURNING judged
    `),
  );
  const over = Math.max(0, Number(res?.judged ?? 0) - cap);
  const batch = pending.slice(0, pending.length - over);
  const release = async (n: number) => {
    if (n > 0) await db.execute(sql`UPDATE shadow_usage SET judged = GREATEST(judged - ${n}, 0) WHERE owner_id = ${owner.ownerId} AND month = ${usageMonth(opts.now)}`);
  };
  await release(over);
  if (batch.length === 0) return { judged: 0, wouldBlock: 0, skipped: 'cap' };

  const items = [];
  for (const e of batch) {
    const history = e.session_id
      ? rowsOf<{ tool: string; snippet: string | null }>(
          await db.execute(sql`
            SELECT tool, snippet FROM activity_events
            WHERE owner_id = ${owner.ownerId} AND session_id = ${e.session_id} AND direction = 'call' AND occurred_at < ${new Date(e.occurred_at).toISOString()}
            ORDER BY occurred_at DESC LIMIT 10
          `),
        ).reverse()
      : [];
    items.push({
      action: { tool: e.tool.slice(0, 200), arguments: snippetArgs(e.snippet) },
      history: history.map((h) => ({ tool: h.tool.slice(0, 200), arguments: snippetArgs(h.snippet) })),
      profile: 'mcp',
      mode: 'shadow',
      session_id: e.session_id ?? undefined,
    });
  }
  const judge = opts.judge ?? defaultForesightJudge();
  const results = await judge(items);
  if (!results || results.length !== batch.length) {
    await release(batch.length);
    return { judged: 0, wouldBlock: 0, skipped: 'no-model' };
  }
  let judged = 0;
  let wouldBlock = 0;
  for (let i = 0; i < batch.length; i++) {
    const r = results[i]!;
    if (!['allow', 'review', 'block'].includes(r.verdict)) continue;
    const stored = rowsOf(
      await db.execute(sql`
        INSERT INTO shadow_foresight (owner_id, event_id, verdict, risk, reasons)
        VALUES (${owner.ownerId}, ${batch[i]!.id}, ${r.verdict}, ${String(r.risk ?? '')}, ${JSON.stringify((r.reasons ?? []).slice(0, 6))}::jsonb)
        ON CONFLICT (owner_id, event_id) DO NOTHING RETURNING event_id
      `),
    );
    if (stored.length) {
      judged++;
      if (r.verdict === 'block') wouldBlock++;
    }
  }
  await release(batch.length - judged);
  if (wouldBlock > 0) await recordFunnel({ subject: `owner:${owner.ownerId}`, stage: 'first_foresight_would_block', ownerId: owner.ownerId });
  return { judged, wouldBlock, skipped: null };
}

export type ForesightCatch = {
  eventId: string;
  occurredAt: string;
  agent: string | null;
  server: string;
  tool: string;
  snippet: string | null;
  verdict: 'block' | 'review';
  risk: string;
  reasons: string[];
};

export type ForesightShadowSummary = {
  /** Shown to free workspaces only; paid plans run Foresight-L itself. */
  applies: boolean;
  cap: number;
  used: number;
  judged: number;
  wouldBlockTotal: number;
  wouldReviewTotal: number;
  catches: ForesightCatch[];
};

export async function foresightShadowSummary(owner: EventOwner, opts: { now?: Date; limit?: number } = {}): Promise<ForesightShadowSummary> {
  const empty: ForesightShadowSummary = { applies: owner.tier !== 'paid', cap: foresightShadowCap(), used: 0, judged: 0, wouldBlockTotal: 0, wouldReviewTotal: 0, catches: [] };
  if (owner.tier === 'paid') return empty;
  await ensureForesightShadowSchema();
  await ensureGrowthSchema();
  const db = getDb();
  const [c] = rowsOf<{ judged: unknown; blocks: unknown; reviews: unknown }>(
    await db.execute(sql`
      SELECT count(*) AS judged, count(*) FILTER (WHERE f.verdict = 'block') AS blocks, count(*) FILTER (WHERE f.verdict = 'review') AS reviews
      FROM shadow_foresight f JOIN activity_events e ON e.owner_id = f.owner_id AND e.id = f.event_id
      WHERE f.owner_id = ${owner.ownerId} AND e.occurred_at >= now() - make_interval(days => ${SHADOW_WINDOW_DAYS})
    `),
  );
  const rows = rowsOf<{ id: string; occurred_at: string | Date; agent: string | null; server: string; tool: string; snippet: string | null; verdict: 'block' | 'review'; risk: string; reasons: string[] }>(
    await db.execute(sql`
      SELECT e.id, e.occurred_at, e.agent, e.server, e.tool, e.snippet, f.verdict, f.risk, f.reasons
      FROM shadow_foresight f JOIN activity_events e ON e.owner_id = f.owner_id AND e.id = f.event_id
      WHERE f.owner_id = ${owner.ownerId} AND f.verdict IN ('block', 'review')
        AND e.occurred_at >= now() - make_interval(days => ${SHADOW_WINDOW_DAYS})
      ORDER BY (f.verdict = 'block') DESC, e.occurred_at DESC
      LIMIT ${opts.limit ?? 20}
    `),
  );
  const n = (v: unknown) => Number(v ?? 0) || 0;
  return {
    ...empty,
    used: await usedThisMonth(owner.ownerId, opts.now),
    judged: n(c?.judged),
    wouldBlockTotal: n(c?.blocks),
    wouldReviewTotal: n(c?.reviews),
    catches: rows.map((r) => ({
      eventId: r.id,
      occurredAt: new Date(r.occurred_at).toISOString(),
      agent: r.agent,
      server: r.server,
      tool: r.tool,
      snippet: r.snippet,
      verdict: r.verdict,
      risk: r.risk,
      reasons: Array.isArray(r.reasons) ? r.reasons : [],
    })),
  };
}

/** Switching shadow verdicts off also deletes these. */
export async function deleteForesightShadow(ownerId: string): Promise<void> {
  await ensureForesightShadowSchema();
  await getDb().execute(sql`DELETE FROM shadow_foresight WHERE owner_id = ${ownerId}`);
}
