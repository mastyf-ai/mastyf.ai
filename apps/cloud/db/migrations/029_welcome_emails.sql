-- Welcome series: which onboarding emails each new account has had, when the next is due, and opt-outs.
-- Same SQL as lib/welcome/drip.ts, which also creates it on first use.

CREATE TABLE IF NOT EXISTS welcome_emails (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  step_sent INTEGER NOT NULL DEFAULT 0,
  next_at TIMESTAMPTZ,
  opted_out BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_welcome_emails_due ON welcome_emails (next_at) WHERE NOT opted_out AND next_at IS NOT NULL;
