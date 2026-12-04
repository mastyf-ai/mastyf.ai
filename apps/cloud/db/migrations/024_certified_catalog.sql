-- Certified catalog: the latest version each registry reports (checked nightly, so the list never
-- asks npm/PyPI/Docker Hub per page view), servers discovered from public catalogs before they are
-- first scored, and small bits of job state (catalog cursors, the nightly run lock).

ALTER TABLE certified_watch ADD COLUMN IF NOT EXISTS registry_latest TEXT;
ALTER TABLE certified_watch ADD COLUMN IF NOT EXISTS registry_checked_at TIMESTAMPTZ;
ALTER TABLE certified_watch ADD COLUMN IF NOT EXISTS scored BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE certified_watch ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'lookup';
CREATE INDEX IF NOT EXISTS idx_certified_watch_registry_checked ON certified_watch (registry_checked_at ASC NULLS FIRST);
CREATE INDEX IF NOT EXISTS idx_certified_watch_unscored ON certified_watch (scored) WHERE NOT scored;

CREATE TABLE IF NOT EXISTS certified_state (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
