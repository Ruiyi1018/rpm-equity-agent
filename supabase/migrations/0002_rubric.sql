-- Rubric versioning.
--
-- Each published rubric is stored whole (JSONB) under its version string, so a
-- historical run — which records Run.rubricVersion — can always be reproduced
-- against the exact rubric it was assessed with. Exactly one row is active at a
-- time, enforced by the partial unique index.

create table if not exists rubric_versions (
  version text primary key,
  config jsonb not null,
  published_at timestamptz not null,
  is_active boolean not null default false
);

create unique index if not exists rubric_versions_single_active
  on rubric_versions (is_active)
  where is_active;
