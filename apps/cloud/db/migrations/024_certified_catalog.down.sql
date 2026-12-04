DROP TABLE IF EXISTS certified_state;
DROP INDEX IF EXISTS idx_certified_watch_unscored;
DROP INDEX IF EXISTS idx_certified_watch_registry_checked;
ALTER TABLE certified_watch DROP COLUMN IF EXISTS source;
ALTER TABLE certified_watch DROP COLUMN IF EXISTS scored;
ALTER TABLE certified_watch DROP COLUMN IF EXISTS registry_checked_at;
ALTER TABLE certified_watch DROP COLUMN IF EXISTS registry_latest;
