-- Wayla / Travel-Campanian core schema (v1.1.0, self-hosted PostgreSQL + PostGIS)
-- Qatar-first. Data minimisation per Qatar PDPPL (Law No. 13 of 2016).

create extension if not exists postgis;
create extension if not exists pgcrypto;
create extension if not exists citext;

-- ---------- accounts (own auth, no Firebase / Supabase) ----------
-- Anonymous account on first launch; optional email + password later. Passwords: scrypt hashes only.
create table users (
  id uuid primary key default gen_random_uuid(),
  email citext unique check (email is null or char_length(email) <= 254),
  password_hash text,
  is_anonymous boolean not null default true,
  role text not null default 'user' check (role in ('user','admin')),
  created_at timestamptz not null default now(),
  last_login_at timestamptz,
  disabled_at timestamptz
);

-- Refresh tokens (rotated on every use). Only a SHA-256 hash is stored.
create table auth_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  token_hash text not null unique,
  device text check (char_length(device) <= 120),
  created_at timestamptz not null default now(),
  last_used_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz
);
create index auth_sessions_user_idx on auth_sessions (user_id) where revoked_at is null;

create or replace function touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at = now(); return new; end $$;

-- ---------- users ----------
create table profiles (
  id uuid primary key references users(id) on delete cascade,
  display_name text check (char_length(display_name) <= 60),
  locale text not null default 'en' check (locale in ('en','ar','ml','hi','ur')),
  user_type text not null default 'resident' check (user_type in ('resident','tourist')),
  home_area_id bigint,
  interests text[] not null default '{}',
  budget_level smallint not null default 2 check (budget_level between 1 and 4),
  has_kids boolean not null default false,
  diet text[] not null default '{}',
  transport_pref text not null default 'car' check (transport_pref in ('car','metro','taxi','walk','mixed')),
  ai_consent_at timestamptz,          -- consent before any data goes to the AI provider (Play User Data policy, July 2026)
  location_consent_at timestamptz,
  weekend_drop boolean not null default false, -- opt-in only
  fare_alerts_push boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_touch before update on profiles for each row execute function touch_updated_at();

create or replace function handle_new_user() returns trigger
language plpgsql as $$
begin
  insert into profiles (id) values (new.id) on conflict do nothing;
  return new;
end $$;
create trigger on_user_created after insert on users for each row execute function handle_new_user();

-- ---------- geography ----------
create table areas (
  id bigint generated always as identity primary key,
  name_en text not null,
  name_ar text not null,
  location geography(Point, 4326) not null
);
alter table profiles add constraint profiles_home_area_fk foreign key (home_area_id) references areas(id) on delete set null;

-- places = OUR overlay on Google Places. Google content (names, ratings, hours, photos, reviews) is
-- fetched live and never stored, per Google Maps Platform terms. We may store the place ID forever and
-- lat/lng for up to 30 days (location_refreshed_at; places-sync refreshes it).
create table places (
  id uuid primary key default gen_random_uuid(),
  google_place_id text unique,
  name_en text,                         -- optional admin label (our own text), else Google name fetched live
  location_refreshed_at timestamptz not null default now(),
  name_ar text,
  category text not null check (category in ('beach','park','museum','mall','souq','food','cafe','attraction','desert','mosque','sport','kids','nightlife','other')),
  cuisine text,
  area_id bigint references areas(id) on delete set null,
  location geography(Point, 4326) not null,
  indoor boolean not null default false,
  shaded boolean not null default false,
  family_friendly boolean not null default true,
  wheelchair boolean,
  avg_cost_qar integer check (avg_cost_qar >= 0),
  typical_visit_min integer not null default 60 check (typical_visit_min between 10 and 600),
  tags text[] not null default '{}',
  description_en text,
  description_ar text,
  status text not null default 'active' check (status in ('active','hidden','closed')),
  last_verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index places_location_gix on places using gist (location);
create index places_category_idx on places (category) where status = 'active';
create trigger places_touch before update on places for each row execute function touch_updated_at();

create table place_hours (
  id bigint generated always as identity primary key,
  place_id uuid not null references places(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6), -- 0 = Sunday
  opens time not null,
  closes time not null,               -- closes < opens means past midnight
  season text not null default 'regular' check (season in ('regular','ramadan'))
);
create index place_hours_place_idx on place_hours(place_id);

-- ---------- events ----------
create table events (
  id uuid primary key default gen_random_uuid(),
  title_en text not null,
  title_ar text,
  description_en text,
  category text not null default 'other' check (category in ('fireworks','concert','festival','sport','family','exhibition','food','religious','other')),
  venue_place_id uuid references places(id) on delete set null,
  venue_name text not null,
  location geography(Point, 4326) not null,
  starts_at timestamptz not null,
  ends_at timestamptz,
  gates_open_at timestamptz,
  is_free boolean not null default false,
  price_min_qar integer,
  price_max_qar integer,
  ticket_url text,
  nearest_metro text,
  parking_note text,
  source_name text not null,
  source_url text not null,
  discovered_by text not null default 'admin' check (discovered_by in ('admin','ai_search','partner')),
  status text not null default 'draft' check (status in ('draft','published','cancelled')),
  verified_by uuid references users(id),
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index events_time_idx on events (starts_at) where status = 'published';
create index events_location_gix on events using gist (location);
create trigger events_touch before update on events for each row execute function touch_updated_at();

-- ---------- offers ----------
create table offers (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  merchant_name text not null,
  place_id uuid references places(id) on delete set null,
  category text not null default 'other' check (category in ('food','brunch','shopping','attraction','family','travel','other')),
  discount_text text,
  min_price_qar integer,
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  url text,
  source_type text not null default 'verified' check (source_type in ('verified','partner','web')),
  source_url text,
  discovered_by text not null default 'admin' check (discovered_by in ('admin','ai_search','partner')),
  status text not null default 'draft' check (status in ('draft','published','expired')),
  created_by uuid references users(id),
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index offers_live_idx on offers (ends_at) where status = 'published';
create trigger offers_touch before update on offers for each row execute function touch_updated_at();

-- ---------- plans & trips ----------
create table plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  title text not null,
  plan_date date not null,
  status text not null default 'draft' check (status in ('draft','verified','needs_review','approved','active','completed','cancelled')),
  party_size smallint not null default 1 check (party_size between 1 and 30),
  budget_qar_pp integer,
  transport text not null default 'car',
  verification jsonb not null default '{}'::jsonb,   -- last verification report
  verify_rounds smallint not null default 0,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index plans_user_idx on plans (user_id, plan_date desc);
create trigger plans_touch before update on plans for each row execute function touch_updated_at();

create table plan_stops (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references plans(id) on delete cascade,
  seq smallint not null,
  place_id uuid references places(id) on delete set null,
  event_id uuid references events(id) on delete set null,
  google_place_id text,
  name text not null,
  lat double precision not null,
  lng double precision not null,
  indoor boolean not null default false,
  planned_start timestamptz not null,
  planned_end timestamptz not null,
  leave_by timestamptz,
  travel_min_from_prev integer,
  est_cost_qar_pp integer,
  status text not null default 'pending' check (status in ('pending','arrived','covered','skipped')),
  arrived_at timestamptz,
  covered_at timestamptz,
  checks jsonb not null default '[]'::jsonb,
  unique (plan_id, seq) deferrable initially deferred
);
create index plan_stops_plan_idx on plan_stops (plan_id, seq);

create table plan_changes (
  id bigint generated always as identity primary key,
  plan_id uuid not null references plans(id) on delete cascade,
  kind text not null check (kind in ('extend','leave_now','skip','swap','manual','verify_fix')),
  before jsonb not null,
  after jsonb not null,
  reason text,
  accepted_at timestamptz,
  undone_at timestamptz,
  created_at timestamptz not null default now()
);

create table trips (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references plans(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  last_lat double precision,
  last_lng double precision,
  last_ping_at timestamptz,
  last_prompt_at timestamptz,
  last_prompt_kind text
);
create unique index trips_one_active on trips (user_id) where ended_at is null;

-- ---------- chat ----------
create table chat_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table chat_messages (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references chat_sessions(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  role text not null check (role in ('user','assistant')),
  text text not null,
  payload jsonb not null default '{}'::jsonb,   -- cards, sources, plan id
  created_at timestamptz not null default now()
);
create index chat_messages_session_idx on chat_messages (session_id, created_at);

-- ---------- flights, push, reports ----------
create table fare_alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  origin char(3) not null default 'DOH',
  destination char(3) not null,
  depart_month char(7) not null check (depart_month ~ '^\d{4}-\d{2}$'),
  max_price_qar integer not null check (max_price_qar > 0),
  active boolean not null default true,
  last_price_qar integer,
  last_checked_at timestamptz,
  last_notified_at timestamptz,
  created_at timestamptz not null default now()
);
create index fare_alerts_active_idx on fare_alerts (active, last_checked_at);

create table push_tokens (
  user_id uuid not null references users(id) on delete cascade,
  token text not null,
  platform text not null check (platform in ('android','ios','web')),
  updated_at timestamptz not null default now(),
  primary key (user_id, token)
);

create table notifications_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references users(id) on delete cascade,
  kind text not null check (kind in ('weekend_drop','fare_alert','trip_leave','trip_checkin','event')),
  ref_id text,
  title text,
  body text,
  data jsonb not null default '{}'::jsonb,   -- in-app inbox works even when push is off or not set up
  read_at timestamptz,
  sent_at timestamptz not null default now()
);
create index notifications_log_user_idx on notifications_log (user_id, kind, sent_at desc);

create table content_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references users(id) on delete set null,
  target_type text not null check (target_type in ('ai_reply','place','event','offer')),
  target_id text not null,
  reason text not null check (reason in ('wrong_info','offensive','unsafe','closed','other')),
  details text check (char_length(details) <= 1000),
  status text not null default 'open' check (status in ('open','reviewed','actioned','dismissed')),
  created_at timestamptz not null default now()
);

-- ---------- infra ----------
-- AI illustrations (Gemini image / "Nano Banana") for categories, events, offers. Files live on the VPS disk (MEDIA_DIR).
create table media (
  id uuid primary key default gen_random_uuid(),
  target_type text not null check (target_type in ('category','event','offer','area','place')),
  target_id text not null,
  storage_path text not null,               -- file under MEDIA_DIR on the server, served at /media/...
  is_ai_generated boolean not null default true,  -- shown with an "AI illustration" label in the app
  prompt text,
  created_at timestamptz not null default now(),
  unique (target_type, target_id)
);

-- Auto-discovered events/offers land as 'draft' with discovered_by = 'ai_search'; admin approves in one tap.
create table api_cache (
  key text primary key,
  value jsonb not null,
  expires_at timestamptz not null
);
create table rate_limits (
  user_id text not null,                 -- user id, or 'ip:<address>' for login attempts
  bucket text not null,
  window_start timestamptz not null,
  count integer not null default 0,
  primary key (user_id, bucket, window_start)
);

-- Access control is enforced in the API (every route checks the signed-in user or admin role).
-- The database is never exposed to the internet: only the API container can reach it.
