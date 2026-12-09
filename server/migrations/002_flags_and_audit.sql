-- Phase 2: flags, per-environment flag state, and the audit log.

CREATE TABLE flags (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id  UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  -- The key is what SDK code refers to, so it never changes after creation.
  key         TEXT NOT NULL,
  name        TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (project_id, key)
);

-- One row per flag per environment. The same flag can be on in dev and off in prod.
-- version goes up on every change, so a cached copy can be checked against the database.
CREATE TABLE flag_states (
  flag_id        UUID NOT NULL REFERENCES flags(id) ON DELETE CASCADE,
  environment_id UUID NOT NULL REFERENCES environments(id) ON DELETE CASCADE,
  enabled        BOOLEAN NOT NULL DEFAULT false,
  version        INTEGER NOT NULL DEFAULT 1,
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (flag_id, environment_id)
);
CREATE INDEX flag_states_environment_id_idx ON flag_states (environment_id);

-- Written in the same transaction as the change it describes.
-- flag_key and environment_name are copied in, so the history still reads correctly after a delete.
CREATE TABLE audit_logs (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id       UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id          UUID REFERENCES users(id) ON DELETE SET NULL,
  action           TEXT NOT NULL,
  flag_key         TEXT,
  environment_name TEXT,
  before           JSONB,
  after            JSONB,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX audit_logs_project_created_idx ON audit_logs (project_id, created_at DESC);
