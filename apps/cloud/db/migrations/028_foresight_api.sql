-- Standalone Foresight-L API subscriptions: a workspace that bought an API plan, until when. Separate from
-- licenses so an API-only buyer never gets Shield seats or devices.

CREATE TABLE IF NOT EXISTS foresight_api_subscriptions (
  org_id TEXT PRIMARY KEY,
  plan TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
