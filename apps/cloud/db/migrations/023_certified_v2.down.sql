DROP INDEX IF EXISTS idx_deep_scan_jobs_pending_unique;
ALTER TABLE deep_scan_jobs DROP COLUMN IF EXISTS kind;
ALTER TABLE deep_scan_jobs DROP COLUMN IF EXISTS version;
DROP TABLE IF EXISTS finding_disputes;
DROP TABLE IF EXISTS certified_subscriptions;
DROP TABLE IF EXISTS certified_release_events;
DROP TABLE IF EXISTS certified_watch;
DROP TABLE IF EXISTS package_live_probes;
