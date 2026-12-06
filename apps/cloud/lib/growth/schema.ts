/**
 * The growth tables (shadow verdicts, funnel), created on first use when missing, the same way as
 * Certified's (see certified-schema.ts). The SQL is db/migrations/025_growth.sql; a test keeps them
 * identical.
 */
import { sql } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { statements } from '@/lib/certified-schema';

export const GROWTH_MIGRATION = { name: '025_growth.sql', sql: "-- Growth: Protocol X shadow verdicts on uploaded activity (opt-in, capped on free plans) and the\n-- open-source-to-paid funnel.\n\n-- A workspace that switched shadow verdicts on (`mastyf-ai shadow on`). No row means off.\nCREATE TABLE IF NOT EXISTS shadow_settings (\n  owner_id TEXT PRIMARY KEY,\n  enabled_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\n-- Protocol X's verdict on one uploaded, already-allowed call. Judged after the fact; never blocks.\nCREATE TABLE IF NOT EXISTS shadow_verdicts (\n  owner_id TEXT NOT NULL,\n  event_id TEXT NOT NULL,\n  choice TEXT NOT NULL CHECK (choice IN ('safe', 'unsafe')),\n  confidence REAL NOT NULL,\n  judged_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  PRIMARY KEY (owner_id, event_id)\n);\nCREATE INDEX IF NOT EXISTS idx_shadow_verdicts_owner_time ON shadow_verdicts (owner_id, judged_at DESC);\n\n-- Judgements used per workspace per calendar month (UTC), for the free cap.\nCREATE TABLE IF NOT EXISTS shadow_usage (\n  owner_id TEXT NOT NULL,\n  month TEXT NOT NULL,\n  judged INTEGER NOT NULL DEFAULT 0,\n  PRIMARY KEY (owner_id, month)\n);\n\n-- The first time each machine (or workspace) reached a funnel stage.\nCREATE TABLE IF NOT EXISTS funnel_events (\n  subject TEXT NOT NULL,\n  stage TEXT NOT NULL,\n  owner_id TEXT,\n  first_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  PRIMARY KEY (subject, stage)\n);\nCREATE INDEX IF NOT EXISTS idx_funnel_events_stage ON funnel_events (stage, first_at DESC);\n" };

let ready: Promise<boolean> | null = null;

async function alreadyApplied(): Promise<boolean> {
  try {
    const r = (await getDb().execute(sql`
      SELECT to_regclass('shadow_settings') IS NOT NULL
         AND to_regclass('shadow_verdicts') IS NOT NULL
         AND to_regclass('shadow_usage') IS NOT NULL
         AND to_regclass('funnel_events') IS NOT NULL AS ok
    `)) as unknown as Array<{ ok: boolean }>;
    return r[0]?.ok === true;
  } catch {
    return false;
  }
}

async function apply(): Promise<boolean> {
  if (await alreadyApplied()) return true;
  const db = getDb();
  let ok = true;
  for (const stmt of statements(GROWTH_MIGRATION.sql)) {
    try {
      await db.execute(sql.raw(stmt));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!/already exists|duplicate key/i.test(msg)) {
        ok = false;
        console.error(`[growth-schema] ${msg.slice(0, 200)}`);
      }
    }
  }
  if (ok) {
    try {
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS _cloud_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())
      `);
      await db.execute(sql`INSERT INTO _cloud_migrations (name) VALUES (${GROWTH_MIGRATION.name}) ON CONFLICT (name) DO NOTHING`);
    } catch {
      /* bookkeeping only */
    }
  }
  return ok;
}

/** Resolves true once the growth tables exist. Runs at most once per process (retried after a failure). */
export function ensureGrowthSchema(): Promise<boolean> {
  if (!ready) {
    ready = apply().catch(() => false);
    void ready.then((ok) => {
      if (!ok) ready = null;
    });
  }
  return ready;
}
