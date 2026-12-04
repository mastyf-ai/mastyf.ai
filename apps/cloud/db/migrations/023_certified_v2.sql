-- Certified v2: live sandbox probes, release history and alerts, maintainer disputes,
-- and the nightly watch list for new releases.

-- Latest live sandbox probe result per release (written by the scan worker).
CREATE TABLE IF NOT EXISTS package_live_probes (
  package_name TEXT NOT NULL,
  version TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ok', 'unable', 'needs-config')),
  result JSONB NOT NULL,
  ran_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (package_name, version)
);

-- One row per scored package: the release we last saw, for the nightly new-release check.
CREATE TABLE IF NOT EXISTS certified_watch (
  package_name TEXT PRIMARY KEY,
  latest_version TEXT NOT NULL,
  checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_certified_watch_checked ON certified_watch (checked_at ASC);

-- A new release was scored: what changed against the previous release.
CREATE TABLE IF NOT EXISTS certified_release_events (
  id BIGSERIAL PRIMARY KEY,
  package_name TEXT NOT NULL,
  from_version TEXT NOT NULL,
  to_version TEXT NOT NULL,
  from_score INTEGER,
  to_score INTEGER,
  diff JSONB NOT NULL,
  worsened BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  notified_at TIMESTAMPTZ,
  UNIQUE (package_name, from_version, to_version)
);
CREATE INDEX IF NOT EXISTS idx_release_events_pkg ON certified_release_events (package_name, created_at DESC);

-- Email alerts for a package (double opt-in; the token confirms and unsubscribes).
CREATE TABLE IF NOT EXISTS certified_subscriptions (
  id TEXT PRIMARY KEY,
  package_name TEXT NOT NULL,
  email TEXT NOT NULL,
  token TEXT NOT NULL UNIQUE,
  confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  confirmed_at TIMESTAMPTZ,
  UNIQUE (package_name, email)
);
CREATE INDEX IF NOT EXISTS idx_cert_subs_pkg ON certified_subscriptions (package_name) WHERE confirmed;

-- A maintainer (or anyone) disputes a code-scan finding. Shown publicly; only an upheld dispute
-- removes the finding from the score.
CREATE TABLE IF NOT EXISTS finding_disputes (
  id TEXT PRIMARY KEY,
  package_name TEXT NOT NULL,
  version TEXT NOT NULL,
  finding_key TEXT NOT NULL,
  finding_title TEXT NOT NULL,
  reason TEXT NOT NULL,
  reporter_user_id TEXT NOT NULL,
  reporter_email TEXT NOT NULL,
  maintainer_verified BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'upheld', 'rejected')),
  reviewer_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ,
  UNIQUE (package_name, version, finding_key, reporter_user_id)
);
CREATE INDEX IF NOT EXISTS idx_disputes_pkg ON finding_disputes (package_name, version);

-- Scan jobs can now be a live sandbox probe of a specific release.
ALTER TABLE deep_scan_jobs ADD COLUMN IF NOT EXISTS version TEXT;
ALTER TABLE deep_scan_jobs ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'rescore';
CREATE UNIQUE INDEX IF NOT EXISTS idx_deep_scan_jobs_pending_unique
  ON deep_scan_jobs (package_name, kind, COALESCE(version, ''))
  WHERE status IN ('pending', 'running');
