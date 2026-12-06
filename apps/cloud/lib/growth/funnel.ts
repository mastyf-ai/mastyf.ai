/**
 * The open-source-to-paid funnel: the first time each machine or workspace reached a stage. Machines
 * report their own stages only when they already send activity (a key is set and uploads are on);
 * the site records the rest (shadow verdicts, a second teammate, a paid plan).
 */
import { sql } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { rowsOf } from '@/lib/dashboard-shared';
import { ensureGrowthSchema } from './schema';

/** In funnel order. */
export const FUNNEL_STAGES = [
  'connected',
  'certified_check',
  'damage_map',
  'shadow_enabled',
  'first_shadow_verdict',
  'first_would_block',
  'first_foresight_would_block',
  'weekly_report',
  'compliance_pack',
  'ci_check',
  'shield_handoff',
  'foresight_key',
  'second_user',
  'paid',
] as const;
export type FunnelStage = (typeof FUNNEL_STAGES)[number];

/** Stages a machine may report about itself; the rest are recorded by the site. */
export const CLIENT_STAGES: readonly FunnelStage[] = [
  'connected',
  'certified_check',
  'damage_map',
  'weekly_report',
  'compliance_pack',
  'ci_check',
  'shield_handoff',
];

export function isFunnelStage(v: unknown): v is FunnelStage {
  return typeof v === 'string' && (FUNNEL_STAGES as readonly string[]).includes(v);
}

/** Best effort: a funnel write never fails the request it rides on. */
export async function recordFunnel(e: { subject: string; stage: FunnelStage; ownerId?: string | null }): Promise<void> {
  try {
    await ensureGrowthSchema();
    await getDb().execute(sql`
      INSERT INTO funnel_events (subject, stage, owner_id) VALUES (${e.subject.slice(0, 160)}, ${e.stage}, ${e.ownerId ?? null})
      ON CONFLICT (subject, stage) DO NOTHING
    `);
  } catch {
    /* metrics only */
  }
}

export type FunnelRow = { stage: FunnelStage; subjects: number; owners: number; last7d: number };

/** Counts per stage, in funnel order. */
export async function funnelCounts(): Promise<FunnelRow[]> {
  await ensureGrowthSchema();
  const rows = rowsOf<{ stage: string; subjects: unknown; owners: unknown; last7d: unknown }>(
    await getDb().execute(sql`
      SELECT stage,
             count(*) AS subjects,
             count(DISTINCT owner_id) AS owners,
             count(*) FILTER (WHERE first_at >= now() - interval '7 days') AS last7d
      FROM funnel_events GROUP BY stage
    `),
  );
  const by = new Map(rows.map((r) => [r.stage, r]));
  const n = (v: unknown) => Number(v ?? 0) || 0;
  return FUNNEL_STAGES.map((stage) => {
    const r = by.get(stage);
    return { stage, subjects: n(r?.subjects), owners: n(r?.owners), last7d: n(r?.last7d) };
  });
}
