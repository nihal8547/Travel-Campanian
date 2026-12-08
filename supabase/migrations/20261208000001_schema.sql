-- Wayla / Travel-Campanian core schema (v1.0.0)
-- Qatar-first. Data minimisation per Qatar PDPPL (Law No. 13 of 2016).

create extension if not exists postgis with schema extensions;
create extension if not exists pgcrypto with schema extensions;

-- ---------- helpers ----------
create table public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.admins where user_id = auth.uid());
$$;

create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at = now(); return new; end $$;

-- ---------- users ----------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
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
create trigger profiles_touch before update on public.profiles for each row execute function public.touch_updated_at();

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- ---------- geography ----------
create table public.areas (
  id bigint generated always as identity primary key,
  name_en text not null,
  name_ar text not null,
  location extensions.geography(Point, 4326) not null
);
alter table public.profiles add constraint profiles_home_area_fk foreign key (home_area_id) references public.areas(id) on delete set null;

-- places = OUR overlay on Google Places. Google content (names, ratings, hours, photos, reviews) is
-- fetched live and never stored, per Google Maps Platform terms. We may store the place ID forever and
-- lat/lng for up to 30 days (location_refreshed_at; places-sync refreshes it).
create table public.places (
  id uuid primary key default gen_random_uuid(),
  google_place_id text unique,
  name_en text,                         -- optional admin label (our own text), else Google name fetched live
  location_refreshed_at timestamptz not null default now(),
  name_ar text,
  category text not null check (category in ('beach','park','museum','mall','souq','food','cafe','attraction','desert','mosque','sport','kids','nightlife','other')),
  cuisine text,
  area_id bigint references public.areas(id) on delete set null,
  location extensions.geography(Point, 4326) not null,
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
create index places_location_gix on public.places using gist (location);
create index places_category_idx on public.places (category) where status = 'active';
create trigger places_touch before update on public.places for each row execute function public.touch_updated_at();

create table public.place_hours (
  id bigint generated always as identity primary key,
  place_id uuid not null references public.places(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6), -- 0 = Sunday
  opens time not null,
  closes time not null,               -- closes < opens means past midnight
  season text not null default 'regular' check (season in ('regular','ramadan'))
);
create index place_hours_place_idx on public.place_hours(place_id);

-- ---------- events ----------
create table public.events (
  id uuid primary key default gen_random_uuid(),
  title_en text not null,
  title_ar text,
  description_en text,
  category text not null default 'other' check (category in ('fireworks','concert','festival','sport','family','exhibition','food','religious','other')),
  venue_place_id uuid references public.places(id) on delete set null,
  venue_name text not null,
  location extensions.geography(Point, 4326) not null,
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
  verified_by uuid references auth.users(id),
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index events_time_idx on public.events (starts_at) where status = 'published';
create index events_location_gix on public.events using gist (location);
create trigger events_touch before update on public.events for each row execute function public.touch_updated_at();

-- ---------- offers ----------
create table public.offers (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  merchant_name text not null,
  place_id uuid references public.places(id) on delete set null,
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
  created_by uuid references auth.users(id),
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index offers_live_idx on public.offers (ends_at) where status = 'published';
create trigger offers_touch before update on public.offers for each row execute function public.touch_updated_at();

-- ---------- plans & trips ----------
create table public.plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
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
create index plans_user_idx on public.plans (user_id, plan_date desc);
create trigger plans_touch before update on public.plans for each row execute function public.touch_updated_at();

create table public.plan_stops (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.plans(id) on delete cascade,
  seq smallint not null,
  place_id uuid references public.places(id) on delete set null,
  event_id uuid references public.events(id) on delete set null,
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
create index plan_stops_plan_idx on public.plan_stops (plan_id, seq);

create table public.plan_changes (
  id bigint generated always as identity primary key,
  plan_id uuid not null references public.plans(id) on delete cascade,
  kind text not null check (kind in ('extend','leave_now','skip','swap','manual','verify_fix')),
  before jsonb not null,
  after jsonb not null,
  reason text,
  accepted_at timestamptz,
  undone_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.trips (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.plans(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  last_lat double precision,
  last_lng double precision,
  last_ping_at timestamptz,
  last_prompt_at timestamptz,
  last_prompt_kind text
);
create unique index trips_one_active on public.trips (user_id) where ended_at is null;

-- ---------- chat ----------
create table public.chat_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.chat_sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user','assistant')),
  text text not null,
  payload jsonb not null default '{}'::jsonb,   -- cards, sources, plan id
  created_at timestamptz not null default now()
);
create index chat_messages_session_idx on public.chat_messages (session_id, created_at);

-- ---------- flights, push, reports ----------
create table public.fare_alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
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
create index fare_alerts_active_idx on public.fare_alerts (active, last_checked_at);

create table public.push_tokens (
  user_id uuid not null references auth.users(id) on delete cascade,
  token text not null,
  platform text not null check (platform in ('android','ios','web')),
  updated_at timestamptz not null default now(),
  primary key (user_id, token)
);

create table public.notifications_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('weekend_drop','fare_alert','trip_leave','trip_checkin','event')),
  ref_id text,
  sent_at timestamptz not null default now()
);
create index notifications_log_user_idx on public.notifications_log (user_id, kind, sent_at desc);

create table public.content_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  target_type text not null check (target_type in ('ai_reply','place','event','offer')),
  target_id text not null,
  reason text not null check (reason in ('wrong_info','offensive','unsafe','closed','other')),
  details text check (char_length(details) <= 1000),
  status text not null default 'open' check (status in ('open','reviewed','actioned','dismissed')),
  created_at timestamptz not null default now()
);

-- ---------- infra ----------
-- AI illustrations (Gemini image / "Nano Banana") for categories, events, offers. Stored in Storage bucket 'media'.
create table public.media (
  id uuid primary key default gen_random_uuid(),
  target_type text not null check (target_type in ('category','event','offer','area','place')),
  target_id text not null,
  storage_path text not null,
  is_ai_generated boolean not null default true,  -- shown with an "AI illustration" label in the app
  prompt text,
  created_at timestamptz not null default now(),
  unique (target_type, target_id)
);
alter table public.media enable row level security;
create policy media_read on public.media for select using (true);
create policy media_admin on public.media for all using (public.is_admin()) with check (public.is_admin());

-- Auto-discovered events/offers land as 'draft' with discovered_by = 'ai_search'; admin approves in one tap.
create table public.api_cache (
  key text primary key,
  value jsonb not null,
  expires_at timestamptz not null
);
create table public.rate_limits (
  user_id uuid not null,
  bucket text not null,
  window_start timestamptz not null,
  count integer not null default 0,
  primary key (user_id, bucket, window_start)
);

-- ---------- RLS ----------
alter table public.admins enable row level security;
alter table public.profiles enable row level security;
alter table public.areas enable row level security;
alter table public.places enable row level security;
alter table public.place_hours enable row level security;
alter table public.events enable row level security;
alter table public.offers enable row level security;
alter table public.plans enable row level security;
alter table public.plan_stops enable row level security;
alter table public.plan_changes enable row level security;
alter table public.trips enable row level security;
alter table public.chat_sessions enable row level security;
alter table public.chat_messages enable row level security;
alter table public.fare_alerts enable row level security;
alter table public.push_tokens enable row level security;
alter table public.notifications_log enable row level security;
alter table public.content_reports enable row level security;
alter table public.api_cache enable row level security;   -- service role only
alter table public.rate_limits enable row level security; -- service role only

create policy admins_self on public.admins for select using (user_id = auth.uid());

create policy profiles_own on public.profiles for all using (id = auth.uid()) with check (id = auth.uid());
create policy profiles_admin_read on public.profiles for select using (public.is_admin());

create policy areas_read on public.areas for select using (true);
create policy areas_admin on public.areas for all using (public.is_admin()) with check (public.is_admin());

create policy places_read on public.places for select using (status = 'active' or public.is_admin());
create policy places_admin on public.places for all using (public.is_admin()) with check (public.is_admin());
create policy place_hours_read on public.place_hours for select using (true);
create policy place_hours_admin on public.place_hours for all using (public.is_admin()) with check (public.is_admin());

create policy events_read on public.events for select using (status = 'published' or public.is_admin());
create policy events_admin on public.events for all using (public.is_admin()) with check (public.is_admin());

create policy offers_read on public.offers for select using ((status = 'published' and ends_at > now()) or public.is_admin());
create policy offers_admin on public.offers for all using (public.is_admin()) with check (public.is_admin());

create policy plans_own on public.plans for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy plan_stops_own on public.plan_stops for all
  using (exists (select 1 from public.plans p where p.id = plan_id and p.user_id = auth.uid()))
  with check (exists (select 1 from public.plans p where p.id = plan_id and p.user_id = auth.uid()));
create policy plan_changes_own on public.plan_changes for select
  using (exists (select 1 from public.plans p where p.id = plan_id and p.user_id = auth.uid()));
create policy trips_own on public.trips for select using (user_id = auth.uid());

create policy chat_sessions_own on public.chat_sessions for select using (user_id = auth.uid());
create policy chat_messages_own on public.chat_messages for select using (user_id = auth.uid());

create policy fare_alerts_own on public.fare_alerts for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy push_tokens_own on public.push_tokens for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy reports_insert on public.content_reports for insert with check (user_id = auth.uid());
create policy reports_admin on public.content_reports for all using (public.is_admin()) with check (public.is_admin());
