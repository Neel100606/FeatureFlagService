-- Scheduled flag changes. The worker reads a row when its job fires, and marks it done or cancelled.
CREATE TABLE flag_schedules (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id     UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  flag_id        UUID NOT NULL REFERENCES flags(id) ON DELETE CASCADE,
  environment_id UUID NOT NULL REFERENCES environments(id) ON DELETE CASCADE,
  enabled        BOOLEAN NOT NULL,
  run_at         TIMESTAMPTZ NOT NULL,
  status         TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'done', 'cancelled', 'failed')),
  created_by     UUID NOT NULL REFERENCES users(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at    TIMESTAMPTZ,
  error          TEXT
);
CREATE INDEX flag_schedules_flag_idx ON flag_schedules (flag_id, status);

-- Evaluation counts per environment, flag, variant and minute. The worker adds batches here every minute.
CREATE TABLE evaluation_counts (
  environment_id UUID NOT NULL REFERENCES environments(id) ON DELETE CASCADE,
  flag_key       TEXT NOT NULL,
  variant        TEXT NOT NULL,
  minute         TIMESTAMPTZ NOT NULL,
  count          BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (environment_id, flag_key, variant, minute)
);
