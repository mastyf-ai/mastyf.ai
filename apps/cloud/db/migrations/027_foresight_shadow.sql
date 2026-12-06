-- Foresight-L shadow verdicts for free workspaces: what Foresight-L would have done with calls their
-- rules allowed, judged after the fact on the redacted activity they already upload. Never enforced.

CREATE TABLE IF NOT EXISTS shadow_foresight (
  owner_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  verdict TEXT NOT NULL CHECK (verdict IN ('allow', 'review', 'block')),
  risk TEXT NOT NULL,
  reasons JSONB NOT NULL DEFAULT '[]'::jsonb,
  judged_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (owner_id, event_id)
);
CREATE INDEX IF NOT EXISTS idx_shadow_foresight_owner_time ON shadow_foresight (owner_id, judged_at DESC);
