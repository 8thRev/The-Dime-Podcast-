-- db/dinner/001_init.sql
-- Table for Six (issues #119, #120). Run once against the Supabase database
-- (SQL editor or psql). Everything lives in its own `dinner` schema because
-- the database is shared with another app.
--
-- Row level security is on for every table with no policies, so the anon and
-- authenticated roles (PostgREST) see nothing. The site connects server side
-- with the DATABASE_URL role, which owns the tables and bypasses RLS.
--
-- Keys, foreign keys and anything a constraint or query needs are columns.
-- The rest of each record is `data` jsonb, mapped by lib/dinner/tables.js;
-- keep the two files in step.

create schema if not exists dinner;

create table if not exists dinner.events (
  id          text primary key,
  slug        text not null,
  status      text not null check (status in ('draft','open','closed','matching','offered','reserved','completed','canceled')),
  paused      boolean not null default false,
  created_at  timestamptz not null default now(),
  data        jsonb not null default '{}'::jsonb
);
create unique index if not exists events_slug_key on dinner.events (slug);

create table if not exists dinner.venues (
  id        text primary key,
  event_id  text not null references dinner.events(id) on delete cascade,
  data      jsonb not null default '{}'::jsonb
);
create index if not exists venues_event_idx on dinner.venues (event_id);

create table if not exists dinner.registrations (
  id          text primary key,
  event_id    text not null references dinner.events(id) on delete cascade,
  seq         integer not null,
  email_norm  text not null,
  status      text not null,
  created_at  timestamptz not null default now(),
  data        jsonb not null default '{}'::jsonb
);
-- One registration per normalised email per event.
create unique index if not exists registrations_event_email_key on dinner.registrations (event_id, email_norm);
create unique index if not exists registrations_event_seq_key on dinner.registrations (event_id, seq);
create index if not exists registrations_event_status_idx on dinner.registrations (event_id, status);

create table if not exists dinner.groups (
  id        text primary key,
  event_id  text not null references dinner.events(id) on delete cascade,
  status    text not null check (status in ('offered','awaiting-reservation','reserved','completed','canceled')),
  data      jsonb not null default '{}'::jsonb
);
create index if not exists groups_event_idx on dinner.groups (event_id);

create table if not exists dinner.memberships (
  id               text primary key,
  event_id         text not null references dinner.events(id) on delete cascade,
  group_id         text not null references dinner.groups(id) on delete cascade,
  registration_id  text not null references dinner.registrations(id) on delete cascade,
  state            text not null check (state in ('offered','accepted','confirmed','declined','expired','withdrawn','canceled')),
  active           boolean not null,
  data             jsonb not null default '{}'::jsonb,
  constraint memberships_active_matches_state check (active = (state in ('offered','accepted','confirmed')))
);
-- One live seat per guest: a second concurrent offer or accept fails here
-- even if application locking were bypassed.
create unique index if not exists memberships_one_active_key on dinner.memberships (registration_id) where active;
create index if not exists memberships_group_idx on dinner.memberships (group_id, state);
create index if not exists memberships_event_idx on dinner.memberships (event_id);

create table if not exists dinner.tokens (
  id               text primary key,
  token_hash       text not null,
  purpose          text not null check (purpose in ('verify','manage','offer','plans','feedback')),
  registration_id  text not null references dinner.registrations(id) on delete cascade,
  event_id         text not null references dinner.events(id) on delete cascade,
  expires_at       timestamptz not null,
  data             jsonb not null default '{}'::jsonb
);
create unique index if not exists tokens_hash_key on dinner.tokens (token_hash);
create index if not exists tokens_registration_idx on dinner.tokens (registration_id);

create table if not exists dinner.jobs (
  id           text primary key,
  event_id     text references dinner.events(id) on delete cascade,
  dedupe_key   text not null,
  kind         text not null,
  status       text not null check (status in ('pending','running','sent','failed','skipped')),
  run_at       timestamptz not null,
  lease_until  timestamptz,
  attempts     integer not null default 0,
  data         jsonb not null default '{}'::jsonb
);
-- The outbox guarantee: one row per event/group/recipient/message.
create unique index if not exists jobs_dedupe_key on dinner.jobs (dedupe_key);
create index if not exists jobs_due_idx on dinner.jobs (status, run_at);
create index if not exists jobs_event_idx on dinner.jobs (event_id);

create table if not exists dinner.feedback (
  id               text primary key,
  event_id         text not null references dinner.events(id) on delete cascade,
  registration_id  text not null references dinner.registrations(id) on delete cascade,
  data             jsonb not null default '{}'::jsonb
);
create unique index if not exists feedback_registration_key on dinner.feedback (registration_id);
create index if not exists feedback_event_idx on dinner.feedback (event_id);

create table if not exists dinner.alerts (
  id           text primary key,
  event_id     text not null references dinner.events(id) on delete cascade,
  key          text not null,
  resolved_at  timestamptz,
  data         jsonb not null default '{}'::jsonb
);
create unique index if not exists alerts_event_key on dinner.alerts (event_id, key);

-- Admin audit trail: actions and contact reveals. Never holds PII.
create table if not exists dinner.audit (
  id        text primary key,
  event_id  text references dinner.events(id) on delete cascade,
  at        timestamptz not null default now(),
  data      jsonb not null default '{}'::jsonb
);
create index if not exists audit_event_idx on dinner.audit (event_id, at);

create table if not exists dinner.observations (
  id        text primary key,
  event_id  text not null references dinner.events(id) on delete cascade,
  at        timestamptz not null default now(),
  data      jsonb not null default '{}'::jsonb
);
create index if not exists observations_event_idx on dinner.observations (event_id);

-- Separately consented opt-ins from the #120 survey. Survives the 90 day
-- event purge on purpose: it is the explicit consent record. No foreign key
-- to events for the same reason.
create table if not exists dinner.optins (
  id          text primary key,
  email_norm  text not null,
  scope       text not null check (scope in ('futureDinners','mediaProducts')),
  data        jsonb not null default '{}'::jsonb
);
create unique index if not exists optins_email_scope_key on dinner.optins (email_norm, scope);

alter table dinner.events        enable row level security;
alter table dinner.venues        enable row level security;
alter table dinner.registrations enable row level security;
alter table dinner.groups        enable row level security;
alter table dinner.memberships   enable row level security;
alter table dinner.tokens        enable row level security;
alter table dinner.jobs          enable row level security;
alter table dinner.feedback      enable row level security;
alter table dinner.alerts        enable row level security;
alter table dinner.audit         enable row level security;
alter table dinner.observations  enable row level security;
alter table dinner.optins        enable row level security;

-- Belt and braces: PostgREST roles get no grants on this schema at all.
revoke all on schema dinner from anon, authenticated;
revoke all on all tables in schema dinner from anon, authenticated;
