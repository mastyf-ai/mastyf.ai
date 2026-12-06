/** foresight_accounts, created on first use when missing (same pattern as certified-schema). */
import { sql } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { statements } from '@/lib/certified-schema';

export const FORESIGHT_MIGRATION = { name: '026_foresight.sql', sql: "-- Foresight-L for paying workspaces: the hosted API tenant each workspace (or Shield buyer) owns,\n-- and its key, encrypted with FORESIGHT_KEY_SECRET so the dashboard and Shield can hand it over.\n\nCREATE TABLE IF NOT EXISTS foresight_accounts (\n  owner_id TEXT PRIMARY KEY,\n  tenant_id TEXT NOT NULL,\n  plan TEXT NOT NULL,\n  status TEXT NOT NULL DEFAULT 'active',\n  key_enc TEXT,\n  key_prefix TEXT,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n" };

let ready: Promise<boolean> | null = null;

async function apply(): Promise<boolean> {
  const db = getDb();
  try {
    const r = (await db.execute(sql`SELECT to_regclass('foresight_accounts') IS NOT NULL AS ok`)) as unknown as Array<{ ok: boolean }>;
    if (r[0]?.ok) return true;
  } catch {
    /* fall through and create */
  }
  for (const stmt of statements(FORESIGHT_MIGRATION.sql)) await db.execute(sql.raw(stmt));
  try {
    await db.execute(sql`CREATE TABLE IF NOT EXISTS _cloud_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    await db.execute(sql`INSERT INTO _cloud_migrations (name) VALUES (${FORESIGHT_MIGRATION.name}) ON CONFLICT (name) DO NOTHING`);
  } catch {
    /* bookkeeping only */
  }
  return true;
}

export function ensureForesightSchema(): Promise<boolean> {
  if (!ready) {
    ready = apply().catch((err) => {
      console.error('[foresight-schema]', String(err).slice(0, 200));
      return false;
    });
    void ready.then((ok) => {
      if (!ok) ready = null;
    });
  }
  return ready;
}
