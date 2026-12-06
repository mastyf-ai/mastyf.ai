-- Foresight-L for paying workspaces: the hosted API tenant each workspace (or Shield buyer) owns,
-- and its key, encrypted with FORESIGHT_KEY_SECRET so the dashboard and Shield can hand it over.

CREATE TABLE IF NOT EXISTS foresight_accounts (
  owner_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  plan TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  key_enc TEXT,
  key_prefix TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
