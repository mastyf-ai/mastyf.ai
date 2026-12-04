/**
 * Certified's tables, created on first use when they are missing.
 *
 * Production applies migrations by hand (scripts/migrate.mjs) and 023 had not been applied, which
 * silently disabled release history, alerts, disputes, live probes and the nightly job. Every
 * statement here is idempotent (IF NOT EXISTS) and only creates what is missing; the SQL is the
 * same as db/migrations/023 and 024 (a test checks they stay identical). When it succeeds, the
 * migrations are recorded in _cloud_migrations so scripts/migrate.mjs skips them.
 */
import { sql } from 'drizzle-orm';
import { getDb } from '@/lib/db';

export const CERTIFIED_MIGRATIONS: Array<{ name: string; sql: string }> = [
  { name: '023_certified_v2.sql', sql: "-- Certified v2: live sandbox probes, release history and alerts, maintainer disputes,\n-- and the nightly watch list for new releases.\n\n-- Latest live sandbox probe result per release (written by the scan worker).\nCREATE TABLE IF NOT EXISTS package_live_probes (\n  package_name TEXT NOT NULL,\n  version TEXT NOT NULL,\n  status TEXT NOT NULL CHECK (status IN ('ok', 'unable', 'needs-config')),\n  result JSONB NOT NULL,\n  ran_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  PRIMARY KEY (package_name, version)\n);\n\n-- One row per scored package: the release we last saw, for the nightly new-release check.\nCREATE TABLE IF NOT EXISTS certified_watch (\n  package_name TEXT PRIMARY KEY,\n  latest_version TEXT NOT NULL,\n  checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\nCREATE INDEX IF NOT EXISTS idx_certified_watch_checked ON certified_watch (checked_at ASC);\n\n-- A new release was scored: what changed against the previous release.\nCREATE TABLE IF NOT EXISTS certified_release_events (\n  id BIGSERIAL PRIMARY KEY,\n  package_name TEXT NOT NULL,\n  from_version TEXT NOT NULL,\n  to_version TEXT NOT NULL,\n  from_score INTEGER,\n  to_score INTEGER,\n  diff JSONB NOT NULL,\n  worsened BOOLEAN NOT NULL DEFAULT FALSE,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  notified_at TIMESTAMPTZ,\n  UNIQUE (package_name, from_version, to_version)\n);\nCREATE INDEX IF NOT EXISTS idx_release_events_pkg ON certified_release_events (package_name, created_at DESC);\n\n-- Email alerts for a package (double opt-in; the token confirms and unsubscribes).\nCREATE TABLE IF NOT EXISTS certified_subscriptions (\n  id TEXT PRIMARY KEY,\n  package_name TEXT NOT NULL,\n  email TEXT NOT NULL,\n  token TEXT NOT NULL UNIQUE,\n  confirmed BOOLEAN NOT NULL DEFAULT FALSE,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  confirmed_at TIMESTAMPTZ,\n  UNIQUE (package_name, email)\n);\nCREATE INDEX IF NOT EXISTS idx_cert_subs_pkg ON certified_subscriptions (package_name) WHERE confirmed;\n\n-- A maintainer (or anyone) disputes a code-scan finding. Shown publicly; only an upheld dispute\n-- removes the finding from the score.\nCREATE TABLE IF NOT EXISTS finding_disputes (\n  id TEXT PRIMARY KEY,\n  package_name TEXT NOT NULL,\n  version TEXT NOT NULL,\n  finding_key TEXT NOT NULL,\n  finding_title TEXT NOT NULL,\n  reason TEXT NOT NULL,\n  reporter_user_id TEXT NOT NULL,\n  reporter_email TEXT NOT NULL,\n  maintainer_verified BOOLEAN NOT NULL DEFAULT FALSE,\n  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'upheld', 'rejected')),\n  reviewer_note TEXT,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  resolved_at TIMESTAMPTZ,\n  UNIQUE (package_name, version, finding_key, reporter_user_id)\n);\nCREATE INDEX IF NOT EXISTS idx_disputes_pkg ON finding_disputes (package_name, version);\n\n-- Scan jobs can now be a live sandbox probe of a specific release.\nALTER TABLE deep_scan_jobs ADD COLUMN IF NOT EXISTS version TEXT;\nALTER TABLE deep_scan_jobs ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'rescore';\nCREATE UNIQUE INDEX IF NOT EXISTS idx_deep_scan_jobs_pending_unique\n  ON deep_scan_jobs (package_name, kind, COALESCE(version, ''))\n  WHERE status IN ('pending', 'running');\n" },
  { name: '024_certified_catalog.sql', sql: "-- Certified catalog: the latest version each registry reports (checked nightly, so the list never\n-- asks npm/PyPI/Docker Hub per page view), servers discovered from public catalogs before they are\n-- first scored, and small bits of job state (catalog cursors, the nightly run lock).\n\nALTER TABLE certified_watch ADD COLUMN IF NOT EXISTS registry_latest TEXT;\nALTER TABLE certified_watch ADD COLUMN IF NOT EXISTS registry_checked_at TIMESTAMPTZ;\nALTER TABLE certified_watch ADD COLUMN IF NOT EXISTS scored BOOLEAN NOT NULL DEFAULT TRUE;\nALTER TABLE certified_watch ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'lookup';\nCREATE INDEX IF NOT EXISTS idx_certified_watch_registry_checked ON certified_watch (registry_checked_at ASC NULLS FIRST);\nCREATE INDEX IF NOT EXISTS idx_certified_watch_unscored ON certified_watch (scored) WHERE NOT scored;\n\nCREATE TABLE IF NOT EXISTS certified_state (\n  key TEXT PRIMARY KEY,\n  value JSONB NOT NULL DEFAULT '{}'::jsonb,\n  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n" },
];

/** Split a migration file into statements (no function bodies or quoted semicolons in these files). */
export function statements(text: string): string[] {
  return text
    .split('\n')
    .filter((l) => !l.trim().startsWith('--'))
    .join('\n')
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);
}

let ready: Promise<boolean> | null = null;

/** True when the objects the newest migration creates are really there (not just recorded). */
async function alreadyApplied(): Promise<boolean> {
  try {
    const r = (await getDb().execute(sql`
      SELECT to_regclass('certified_state') IS NOT NULL
         AND to_regclass('finding_disputes') IS NOT NULL
         AND to_regclass('package_live_probes') IS NOT NULL
         AND EXISTS (
           SELECT 1 FROM information_schema.columns
           WHERE table_name = 'certified_watch' AND column_name = 'registry_latest'
         ) AS ok
    `)) as unknown as Array<{ ok: boolean }>;
    return r[0]?.ok === true;
  } catch {
    return false;
  }
}

async function apply(): Promise<boolean> {
  // Fast path: nothing to create (avoids taking DDL locks on every cold start).
  if (await alreadyApplied()) return true;
  const db = getDb();
  let ok = true;
  for (const m of CERTIFIED_MIGRATIONS) {
    let applied = true;
    for (const stmt of statements(m.sql)) {
      try {
        await db.execute(sql.raw(stmt));
      } catch (err) {
        // Concurrent first requests can race on CREATE INDEX; anything else is reported once.
        const msg = err instanceof Error ? err.message : String(err);
        if (!/already exists|duplicate key/i.test(msg)) {
          applied = false;
          console.error(`[certified-schema] ${m.name}: ${msg.slice(0, 200)}`);
        }
      }
    }
    ok &&= applied;
    if (applied) {
      try {
        await db.execute(sql`
          CREATE TABLE IF NOT EXISTS _cloud_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())
        `);
        await db.execute(sql`INSERT INTO _cloud_migrations (name) VALUES (${m.name}) ON CONFLICT (name) DO NOTHING`);
      } catch {
        /* bookkeeping only */
      }
    }
  }
  return ok;
}

/** Resolves true once Certified's tables exist. Runs at most once per process (retried after a failure). */
export function ensureCertifiedSchema(): Promise<boolean> {
  if (!ready) {
    ready = apply().catch(() => false);
    void ready.then((ok) => {
      if (!ok) ready = null;
    });
  }
  return ready;
}
