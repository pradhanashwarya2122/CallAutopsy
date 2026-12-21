-- CallAutopsy schema

CREATE TABLE IF NOT EXISTS calls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  status TEXT NOT NULL,
  input_source TEXT NOT NULL,
  sample_id TEXT,
  injected_fault TEXT,
  stt_provider_used TEXT,
  stt_failover_occurred BOOLEAN DEFAULT FALSE,
  predicted_category TEXT,
  classifier_confidence NUMERIC,
  ab_run_id UUID,
  redacted_transcript TEXT,
  total_cost_usd NUMERIC,
  idempotency_key TEXT UNIQUE
);
ALTER TABLE calls ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE calls ADD COLUMN IF NOT EXISTS idempotency_key TEXT UNIQUE;

CREATE INDEX IF NOT EXISTS idx_calls_started_at ON calls (started_at DESC);
CREATE INDEX IF NOT EXISTS idx_calls_predicted_category ON calls (predicted_category);
CREATE INDEX IF NOT EXISTS idx_calls_injected_fault ON calls (injected_fault);
CREATE INDEX IF NOT EXISTS idx_calls_ab_run_id ON calls (ab_run_id);
CREATE INDEX IF NOT EXISTS idx_calls_status ON calls (status);
CREATE INDEX IF NOT EXISTS idx_calls_stt_provider ON calls (stt_provider_used);

CREATE TABLE IF NOT EXISTS call_stages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  call_id UUID REFERENCES calls(id),
  stage TEXT NOT NULL,
  provider TEXT,
  started_at TIMESTAMPTZ NOT NULL,
  ended_at TIMESTAMPTZ,
  duration_ms INTEGER,
  status TEXT NOT NULL,
  raw_meta JSONB,
  cost_usd NUMERIC
);
CREATE INDEX IF NOT EXISTS idx_call_stages_call_id ON call_stages (call_id);
CREATE INDEX IF NOT EXISTS idx_call_stages_started_at ON call_stages (started_at DESC);
CREATE INDEX IF NOT EXISTS idx_call_stages_provider_stage ON call_stages (provider, stage);

CREATE TABLE IF NOT EXISTS autopsy_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  call_id UUID REFERENCES calls(id),
  report_text TEXT NOT NULL,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_autopsy_call_id ON autopsy_reports (call_id);

CREATE TABLE IF NOT EXISTS ab_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  config_a JSONB NOT NULL,
  config_b JSONB NOT NULL,
  fault_type TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ab_runs_created_at ON ab_runs (created_at DESC);

CREATE TABLE IF NOT EXISTS hallucination_suite_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  total_prompts INTEGER,
  hallucinated_count INTEGER,
  results JSONB
);
CREATE INDEX IF NOT EXISTS idx_hallucination_run_at ON hallucination_suite_runs (run_at DESC);

CREATE TABLE IF NOT EXISTS healing_suggestions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  fault_type TEXT NOT NULL,
  occurrence_count INTEGER,
  suggestion_text TEXT,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_healing_generated_at ON healing_suggestions (generated_at DESC);

CREATE TABLE IF NOT EXISTS sla_config (
  id INTEGER PRIMARY KEY DEFAULT 1,
  max_failure_rate_pct NUMERIC NOT NULL DEFAULT 5,
  window_minutes INTEGER NOT NULL DEFAULT 60
);

CREATE TABLE IF NOT EXISTS sla_breaches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  breached_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  observed_failure_rate_pct NUMERIC,
  notified BOOLEAN DEFAULT FALSE
);
CREATE INDEX IF NOT EXISTS idx_sla_breaches_breached_at ON sla_breaches (breached_at DESC);

CREATE TABLE IF NOT EXISTS user_presets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  fault_type TEXT,
  fault_params JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO sla_config (id, max_failure_rate_pct, window_minutes)
VALUES (1, 5, 60)
ON CONFLICT (id) DO NOTHING;

-- Per-user data isolation: every user-created call is stamped with the browser's workspace id.
-- NULL owner = system-generated (chaos / A-B / seeded demo).
ALTER TABLE calls ADD COLUMN IF NOT EXISTS owner_id UUID;
CREATE INDEX IF NOT EXISTS idx_calls_owner_started ON calls (owner_id, started_at DESC);

-- Call understanding (intent, entities, corrections, sentiment, findings) stored with the call.
ALTER TABLE calls ADD COLUMN IF NOT EXISTS analysis JSONB;
-- A/B runs: owned by a workspace, remember which demo call they used, and tag each call with its side.
ALTER TABLE calls ADD COLUMN IF NOT EXISTS ab_side TEXT;
ALTER TABLE ab_runs ADD COLUMN IF NOT EXISTS owner_id UUID;
ALTER TABLE ab_runs ADD COLUMN IF NOT EXISTS sample_id TEXT;
ALTER TABLE ab_runs ADD COLUMN IF NOT EXISTS iterations INTEGER;
ALTER TABLE ab_runs ADD COLUMN IF NOT EXISTS fault_params JSONB;
CREATE INDEX IF NOT EXISTS idx_ab_runs_owner ON ab_runs (owner_id, created_at DESC);
-- Ops data is per workspace too.
ALTER TABLE hallucination_suite_runs ADD COLUMN IF NOT EXISTS owner_id UUID;
ALTER TABLE healing_suggestions ADD COLUMN IF NOT EXISTS owner_id UUID;
ALTER TABLE sla_breaches ADD COLUMN IF NOT EXISTS owner_id UUID;
CREATE TABLE IF NOT EXISTS workspace_sla (
  owner_id UUID PRIMARY KEY,
  max_failure_rate_pct NUMERIC NOT NULL DEFAULT 5,
  window_minutes INTEGER NOT NULL DEFAULT 60
);

-- A call with no injected fault is only ground truth "ok" when it was made as a control (a calibration run's clean call);
-- a real upload or recording can legitimately fail, so it must not be scored as a classifier mistake.
ALTER TABLE calls ADD COLUMN IF NOT EXISTS label_source TEXT;

-- Money spent outside a pipeline call (hallucination suite, self-healing suggestions), so the spend caps see it.
CREATE TABLE IF NOT EXISTS ai_spend (
  id BIGSERIAL PRIMARY KEY,
  at TIMESTAMPTZ NOT NULL DEFAULT now(),
  owner_id UUID,
  kind TEXT NOT NULL,
  cost_usd NUMERIC(12,6) NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_ai_spend_at ON ai_spend (at DESC);

-- ===== Bot-call checks, accounts, imports, alerts =====

-- 'pipeline' = the built-in simulator; 'bot_call' = a recording of the customer's own bot, checked for what the bot did wrong.
ALTER TABLE calls ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'pipeline';
ALTER TABLE calls ADD COLUMN IF NOT EXISTS title TEXT;
ALTER TABLE calls ADD COLUMN IF NOT EXISTS bot_report JSONB;
ALTER TABLE calls ADD COLUMN IF NOT EXISTS bot_options JSONB;
ALTER TABLE calls ADD COLUMN IF NOT EXISTS error_message TEXT;
CREATE INDEX IF NOT EXISTS idx_calls_owner_kind ON calls (owner_id, kind, started_at DESC);
-- Only calls made after auto-expiry shipped get the default expiry. Older rows stay NULL and are kept until their
-- workspace chooses an expiry itself, so a deploy never deletes data nobody was warned about.
ALTER TABLE calls ADD COLUMN IF NOT EXISTS auto_expires BOOLEAN;
ALTER TABLE calls ALTER COLUMN auto_expires SET DEFAULT TRUE;

CREATE TABLE IF NOT EXISTS audio_blobs (
  call_id UUID NOT NULL REFERENCES calls(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  content_type TEXT NOT NULL,
  bytes BYTEA NOT NULL,
  size INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (call_id, kind)
);

CREATE TABLE IF NOT EXISTS app_secrets (
  name TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  name TEXT,
  password_hash TEXT NOT NULL,
  email_verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (user_id);
CREATE TABLE IF NOT EXISTS email_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL
);

-- A row here means the workspace belongs to an account: its id alone no longer opens it.
CREATE TABLE IF NOT EXISTS workspaces (
  id UUID PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS memberships (
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner','member')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_memberships_user ON memberships (user_id);
CREATE TABLE IF NOT EXISTS invites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner','member')),
  token_hash TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE TABLE IF NOT EXISTS api_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_used_at TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS integrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('twilio','vapi','retell')),
  hook_token TEXT NOT NULL UNIQUE,
  credentials TEXT NOT NULL, -- AES-256-GCM
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_event_at TIMESTAMPTZ,
  last_error TEXT,
  imported_count INTEGER NOT NULL DEFAULT 0,
  UNIQUE (workspace_id, provider)
);

-- What the customer's bot is allowed to say. owner_id is a workspace id, claimed or anonymous.
CREATE TABLE IF NOT EXISTS company_facts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_company_facts_owner ON company_facts (owner_id);

CREATE TABLE IF NOT EXISTS workspace_settings (
  owner_id UUID PRIMARY KEY,
  retention_days INTEGER, -- NULL = server default for new calls; 0 = keep until deleted
  slack_webhook TEXT,     -- AES-256-GCM
  alert_slack BOOLEAN NOT NULL DEFAULT FALSE,
  alert_email BOOLEAN NOT NULL DEFAULT FALSE,
  weekly_summary BOOLEAN NOT NULL DEFAULT FALSE,
  last_weekly_at TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS alert_log (
  id BIGSERIAL PRIMARY KEY,
  owner_id UUID NOT NULL,
  at TIMESTAMPTZ NOT NULL DEFAULT now(),
  kind TEXT NOT NULL,
  channel TEXT NOT NULL,
  ok BOOLEAN NOT NULL,
  detail TEXT
);
CREATE INDEX IF NOT EXISTS idx_alert_log_owner ON alert_log (owner_id, at DESC);
