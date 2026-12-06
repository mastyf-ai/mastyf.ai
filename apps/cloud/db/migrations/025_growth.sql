-- Growth: Protocol X shadow verdicts on uploaded activity (opt-in, capped on free plans) and the
-- open-source-to-paid funnel.

-- A workspace that switched shadow verdicts on (`mastyf-ai shadow on`). No row means off.
CREATE TABLE IF NOT EXISTS shadow_settings (
  owner_id TEXT PRIMARY KEY,
  enabled_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Protocol X's verdict on one uploaded, already-allowed call. Judged after the fact; never blocks.
CREATE TABLE IF NOT EXISTS shadow_verdicts (
  owner_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  choice TEXT NOT NULL CHECK (choice IN ('safe', 'unsafe')),
  confidence REAL NOT NULL,
  judged_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (owner_id, event_id)
);
CREATE INDEX IF NOT EXISTS idx_shadow_verdicts_owner_time ON shadow_verdicts (owner_id, judged_at DESC);

-- Judgements used per workspace per calendar month (UTC), for the free cap.
CREATE TABLE IF NOT EXISTS shadow_usage (
  owner_id TEXT NOT NULL,
  month TEXT NOT NULL,
  judged INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (owner_id, month)
);

-- The first time each machine (or workspace) reached a funnel stage.
CREATE TABLE IF NOT EXISTS funnel_events (
  subject TEXT NOT NULL,
  stage TEXT NOT NULL,
  owner_id TEXT,
  first_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (subject, stage)
);
CREATE INDEX IF NOT EXISTS idx_funnel_events_stage ON funnel_events (stage, first_at DESC);
