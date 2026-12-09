-- Phase 3: flag kinds and variants, targeting rules, rollouts, and segments.

-- A boolean flag has two variants: on (true) and off (false).
-- A multivariate flag has its own list of variant keys. Each variant's value is its key.
ALTER TABLE flags
  ADD COLUMN kind TEXT NOT NULL DEFAULT 'boolean' CHECK (kind IN ('boolean', 'multivariate')),
  ADD COLUMN variants JSONB NOT NULL DEFAULT '[{"key":"on","value":true},{"key":"off","value":false}]';

-- Per environment:
--   off_variant: what users get when the flag is switched off.
--   rules:       ordered list; the first rule whose conditions all match decides the variant.
--   fallthrough: percentage split (variant key -> weight, summing to 100) for everyone no rule matched.
-- Defaults keep Phase 2 behaviour: off serves "off", on serves "on" to everyone.
ALTER TABLE flag_states
  ADD COLUMN off_variant TEXT NOT NULL DEFAULT 'off',
  ADD COLUMN rules JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN fallthrough JSONB NOT NULL DEFAULT '{"on":100}';

-- Segments are reusable groups of conditions, referenced by key from rules.
CREATE TABLE segments (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id  UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  key         TEXT NOT NULL,
  name        TEXT NOT NULL,
  conditions  JSONB NOT NULL DEFAULT '[]',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (project_id, key)
);
