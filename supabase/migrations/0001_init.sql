-- RPM Equity Agent — run persistence.
--
-- Two tables: `runs` (one row per assessment, with the finished report stored as
-- a JSONB snapshot) and `run_events` (the progress log). The report is
-- self-contained, so there is nothing to normalise out of it.
--
-- RLS is intentionally disabled: there are no per-user rows. Access is gated by
-- the app's shared password and the service-role key, which never leaves the
-- server. Do NOT expose the anon key to a client that can reach these tables.

create table if not exists runs (
  id uuid primary key,
  status text not null,
  project_name text not null,
  iso3 text not null,
  country_name text not null,
  stage text not null,
  created_at timestamptz not null,
  error text,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  elapsed_ms integer not null default 0,
  report jsonb
);

create table if not exists run_events (
  id bigint generated always as identity primary key,
  run_id uuid not null references runs (id) on delete cascade,
  seq integer not null,
  step text not null,
  status text not null,
  message text not null,
  detail text,
  at timestamptz not null,
  unique (run_id, seq)
);

create index if not exists runs_created_at_idx on runs (created_at desc);
create index if not exists run_events_run_id_seq_idx on run_events (run_id, seq);
