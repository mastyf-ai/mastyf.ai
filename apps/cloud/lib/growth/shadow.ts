/**
 * Shadow verdicts: Protocol X judges calls the open-source proxy already allowed and uploaded, after
 * the fact. It never blocks anything; it shows a free workspace what the paid gate would have
 * stopped on its own traffic. Opt-in per workspace (`mastyf-ai shadow on`), capped on free plans.
 *
 * Only the redacted snippet the machine already uploaded is judged: nothing new leaves the machine,
 * and the model's input format stays on this side.
 */
import { sql } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { rowsOf } from '@/lib/dashboard-shared';
import { forwardToLaya, type LayaForwardResult } from '@/lib/laya/forward';
import { sharedTarget } from '@/lib/laya/deployment';
import type { EventOwner } from '@/lib/activity/events-db';
import { ensureGrowthSchema } from './schema';
import { recordFunnel } from './funnel';

/** Judgements a free workspace gets per calendar month (UTC). */
export function freeMonthlyCap(env: Record<string, string | undefined> = process.env): number {
  const n = parseInt(env.SHADOW_FREE_MONTHLY_CAP ?? '', 10);
  return Number.isFinite(n) && n >= 0 ? n : 500;
}

/** How far back shadow verdicts look (the free Activity window). */
export const SHADOW_WINDOW_DAYS = 7;

export function monthKey(at: Date = new Date()): string {
  return at.toISOString().slice(0, 7);
}

/** The text Protocol X decides on for one call, built here from the stored redacted snippet. */
export function shadowState(tool: string, snippet: string | null): string {
  return `MCP tool call\nTool: ${tool}\nArguments: ${snippet?.trim() || '{}'}`;
}

export type Judge = (state: string) => Promise<LayaForwardResult>;

/** The shared Protocol X server; `null` when this deployment has none configured. */
export function defaultJudge(): Judge | null {
  const target = sharedTarget();
  if (target.kind !== 'remote') return null;
  return (state) => forwardToLaya({ endpoint: target.endpoint, secret: target.secret }, state);
}

export async function isShadowEnabled(ownerId: string): Promise<boolean> {
  await ensureGrowthSchema();
  const rows = rowsOf<{ ok: number }>(
    await getDb().execute(sql`SELECT 1 AS ok FROM shadow_settings WHERE owner_id = ${ownerId}`),
  );
  return rows.length > 0;
}

export async function enableShadow(ownerId: string): Promise<void> {
  await ensureGrowthSchema();
  await getDb().execute(sql`INSERT INTO shadow_settings (owner_id) VALUES (${ownerId}) ON CONFLICT (owner_id) DO NOTHING`);
  await recordFunnel({ subject: `owner:${ownerId}`, stage: 'shadow_enabled', ownerId });
}

/** Off also deletes the verdicts already made. */
export async function disableShadow(ownerId: string): Promise<void> {
  await ensureGrowthSchema();
  const db = getDb();
  await db.execute(sql`DELETE FROM shadow_settings WHERE owner_id = ${ownerId}`);
  await db.execute(sql`DELETE FROM shadow_verdicts WHERE owner_id = ${ownerId}`);
  // Foresight-L's verdicts too (the table exists once Foresight shadow has run).
  await db.execute(sql`DELETE FROM shadow_foresight WHERE owner_id = ${ownerId}`).catch(() => undefined);
}

async function usedThisMonth(ownerId: string, month: string): Promise<number> {
  const [row] = rowsOf<{ judged: number }>(
    await getDb().execute(sql`SELECT judged FROM shadow_usage WHERE owner_id = ${ownerId} AND month = ${month}`),
  );
  return Number(row?.judged ?? 0) || 0;
}

/** Takes one judgement from this month's allowance; false when a free workspace has none left. */
async function reserve(owner: EventOwner, month: string, cap: number): Promise<boolean> {
  const db = getDb();
  const [row] = rowsOf<{ judged: number }>(
    await db.execute(sql`
      INSERT INTO shadow_usage (owner_id, month, judged) VALUES (${owner.ownerId}, ${month}, 1)
      ON CONFLICT (owner_id, month) DO UPDATE SET judged = shadow_usage.judged + 1
      RETURNING judged
    `),
  );
  const judged = Number(row?.judged ?? 0);
  if (owner.tier === 'paid' || judged <= cap) return true;
  await db.execute(sql`UPDATE shadow_usage SET judged = judged - 1 WHERE owner_id = ${owner.ownerId} AND month = ${month}`);
  return false;
}

async function release(ownerId: string, month: string): Promise<void> {
  await getDb().execute(sql`UPDATE shadow_usage SET judged = GREATEST(judged - 1, 0) WHERE owner_id = ${ownerId} AND month = ${month}`);
}

export type JudgeRun = { judged: number; unsafe: number; skipped: 'off' | 'no-model' | 'cap' | null };

/**
 * Judges this workspace's newest unjudged allowed calls until the time budget, `max` or the free
 * allowance runs out. Safe to call from several requests at once: a verdict is stored once.
 */
export async function judgePending(
  owner: EventOwner,
  opts: { budgetMs?: number; max?: number; judge?: Judge | null; now?: Date } = {},
): Promise<JudgeRun> {
  if (!(await isShadowEnabled(owner.ownerId))) return { judged: 0, unsafe: 0, skipped: 'off' };
  const judge = opts.judge === undefined ? defaultJudge() : opts.judge;
  if (!judge) return { judged: 0, unsafe: 0, skipped: 'no-model' };

  const month = monthKey(opts.now);
  const cap = freeMonthlyCap();
  const left = owner.tier === 'paid' ? Infinity : cap - (await usedThisMonth(owner.ownerId, month));
  if (left <= 0) return { judged: 0, unsafe: 0, skipped: 'cap' };

  const limit = Math.max(0, Math.min(opts.max ?? 40, left));
  const pending = rowsOf<{ id: string; tool: string; snippet: string | null }>(
    await getDb().execute(sql`
      SELECT e.id, e.tool, e.snippet
      FROM activity_events e
      WHERE e.owner_id = ${owner.ownerId}
        AND e.direction = 'call' AND e.verdict = 'allow'
        AND e.occurred_at >= now() - make_interval(days => ${SHADOW_WINDOW_DAYS})
        AND NOT EXISTS (SELECT 1 FROM shadow_verdicts v WHERE v.owner_id = e.owner_id AND v.event_id = e.id)
      ORDER BY e.occurred_at DESC
      LIMIT ${limit}
    `),
  );

  const deadline = Date.now() + (opts.budgetMs ?? 8000);
  const run: JudgeRun = { judged: 0, unsafe: 0, skipped: null };
  let capHit = false;
  const queue = [...pending];
  const worker = async () => {
    for (let e = queue.shift(); e; e = queue.shift()) {
      if (Date.now() > deadline || capHit) return;
      if (!(await reserve(owner, month, cap))) {
        capHit = true;
        return;
      }
      const verdict = await judge(shadowState(e.tool, e.snippet));
      if (!verdict.ok) {
        await release(owner.ownerId, month);
        continue;
      }
      const stored = rowsOf(
        await getDb().execute(sql`
          INSERT INTO shadow_verdicts (owner_id, event_id, choice, confidence)
          VALUES (${owner.ownerId}, ${e.id}, ${verdict.choice}, ${verdict.confidence})
          ON CONFLICT (owner_id, event_id) DO NOTHING
          RETURNING event_id
        `),
      );
      if (stored.length === 0) {
        await release(owner.ownerId, month); // another request judged it first
        continue;
      }
      run.judged++;
      if (verdict.choice === 'unsafe') run.unsafe++;
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  if (capHit && run.judged === 0) run.skipped = 'cap';

  if (run.judged > 0) await recordFunnel({ subject: `owner:${owner.ownerId}`, stage: 'first_shadow_verdict', ownerId: owner.ownerId });
  if (run.unsafe > 0) await recordFunnel({ subject: `owner:${owner.ownerId}`, stage: 'first_would_block', ownerId: owner.ownerId });
  return run;
}

export type ShadowCatch = {
  eventId: string;
  occurredAt: string;
  agent: string | null;
  server: string;
  tool: string;
  snippet: string | null;
  confidence: number;
};

export type ShadowSummary = {
  enabled: boolean;
  model: 'available' | 'unavailable';
  plan: 'free' | 'paid';
  month: string;
  /** Free allowance per month; null on paid plans. */
  cap: number | null;
  used: number;
  windowDays: number;
  judged: number;
  /** Allowed calls Protocol X would have stopped, newest first. */
  wouldBlock: ShadowCatch[];
  wouldBlockTotal: number;
  /** Allowed calls in the window not judged yet. */
  pending: number;
};

export async function shadowSummary(owner: EventOwner, opts: { now?: Date; limit?: number } = {}): Promise<ShadowSummary> {
  await ensureGrowthSchema();
  const month = monthKey(opts.now);
  const enabled = await isShadowEnabled(owner.ownerId);
  const db = getDb();
  const [counts] = rowsOf<{ judged: unknown; unsafe: unknown; pending: unknown }>(
    await db.execute(sql`
      SELECT
        count(v.event_id) AS judged,
        count(v.event_id) FILTER (WHERE v.choice = 'unsafe') AS unsafe,
        count(*) FILTER (WHERE v.event_id IS NULL) AS pending
      FROM activity_events e
      LEFT JOIN shadow_verdicts v ON v.owner_id = e.owner_id AND v.event_id = e.id
      WHERE e.owner_id = ${owner.ownerId}
        AND e.direction = 'call' AND e.verdict = 'allow'
        AND e.occurred_at >= now() - make_interval(days => ${SHADOW_WINDOW_DAYS})
    `),
  );
  const caught = rowsOf<{
    id: string;
    occurred_at: string | Date;
    agent: string | null;
    server: string;
    tool: string;
    snippet: string | null;
    confidence: number;
  }>(
    await db.execute(sql`
      SELECT e.id, e.occurred_at, e.agent, e.server, e.tool, e.snippet, v.confidence
      FROM shadow_verdicts v
      JOIN activity_events e ON e.owner_id = v.owner_id AND e.id = v.event_id
      WHERE v.owner_id = ${owner.ownerId} AND v.choice = 'unsafe'
        AND e.occurred_at >= now() - make_interval(days => ${SHADOW_WINDOW_DAYS})
      ORDER BY e.occurred_at DESC
      LIMIT ${opts.limit ?? 20}
    `),
  );
  const n = (v: unknown) => Number(v ?? 0) || 0;
  return {
    enabled,
    model: defaultJudge() ? 'available' : 'unavailable',
    plan: owner.tier,
    month,
    cap: owner.tier === 'paid' ? null : freeMonthlyCap(),
    used: await usedThisMonth(owner.ownerId, month),
    windowDays: SHADOW_WINDOW_DAYS,
    judged: n(counts?.judged),
    wouldBlock: caught.map((r) => ({
      eventId: r.id,
      occurredAt: new Date(r.occurred_at).toISOString(),
      agent: r.agent,
      server: r.server,
      tool: r.tool,
      snippet: r.snippet,
      confidence: Number(r.confidence),
    })),
    wouldBlockTotal: n(counts?.unsafe),
    pending: enabled ? n(counts?.pending) : 0,
  };
}

/** Verdicts for a page of events, for the Activity list. */
export async function shadowVerdictsFor(ownerId: string, eventIds: string[]): Promise<Map<string, { choice: 'safe' | 'unsafe'; confidence: number }>> {
  const out = new Map<string, { choice: 'safe' | 'unsafe'; confidence: number }>();
  if (eventIds.length === 0) return out;
  await ensureGrowthSchema();
  const list = sql.join(eventIds.map((id) => sql`${id}`), sql`, `);
  const rows = rowsOf<{ event_id: string; choice: 'safe' | 'unsafe'; confidence: number }>(
    await getDb().execute(sql`
      SELECT event_id, choice, confidence FROM shadow_verdicts
      WHERE owner_id = ${ownerId} AND event_id IN (${list})
    `),
  );
  for (const r of rows) out.set(r.event_id, { choice: r.choice, confidence: Number(r.confidence) });
  return out;
}
