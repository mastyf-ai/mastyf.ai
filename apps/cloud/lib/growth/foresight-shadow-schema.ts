/** shadow_foresight, created on first use when missing (db/migrations/027; a test keeps them identical). */
import { sql } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { statements } from '@/lib/certified-schema';

export const FORESIGHT_SHADOW_MIGRATION = { name: '027_foresight_shadow.sql', sql: "-- Foresight-L shadow verdicts for free workspaces: what Foresight-L would have done with calls their\n-- rules allowed, judged after the fact on the redacted activity they already upload. Never enforced.\n\nCREATE TABLE IF NOT EXISTS shadow_foresight (\n  owner_id TEXT NOT NULL,\n  event_id TEXT NOT NULL,\n  verdict TEXT NOT NULL CHECK (verdict IN ('allow', 'review', 'block')),\n  risk TEXT NOT NULL,\n  reasons JSONB NOT NULL DEFAULT '[]'::jsonb,\n  judged_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  PRIMARY KEY (owner_id, event_id)\n);\nCREATE INDEX IF NOT EXISTS idx_shadow_foresight_owner_time ON shadow_foresight (owner_id, judged_at DESC);\n" };

let ready: Promise<boolean> | null = null;

async function apply(): Promise<boolean> {
  const db = getDb();
  try {
    const r = (await db.execute(sql`SELECT to_regclass('shadow_foresight') IS NOT NULL AS ok`)) as unknown as Array<{ ok: boolean }>;
    if (r[0]?.ok) return true;
  } catch {
    /* create below */
  }
  for (const stmt of statements(FORESIGHT_SHADOW_MIGRATION.sql)) await db.execute(sql.raw(stmt));
  try {
    await db.execute(sql`CREATE TABLE IF NOT EXISTS _cloud_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    await db.execute(sql`INSERT INTO _cloud_migrations (name) VALUES (${FORESIGHT_SHADOW_MIGRATION.name}) ON CONFLICT (name) DO NOTHING`);
  } catch {
    /* bookkeeping only */
  }
  return true;
}

export function ensureForesightShadowSchema(): Promise<boolean> {
  if (!ready) {
    ready = apply().catch((err) => {
      console.error('[foresight-shadow-schema]', String(err).slice(0, 200));
      return false;
    });
    void ready.then((ok) => {
      if (!ok) ready = null;
    });
  }
  return ready;
}
