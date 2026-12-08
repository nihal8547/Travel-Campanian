-- Geo search, opening-hours and housekeeping functions

create or replace function public.nearby_places(
  p_lat double precision, p_lng double precision, p_radius_m integer default 5000,
  p_category text default null, p_indoor boolean default null, p_limit integer default 20
) returns table (
  id uuid, name_en text, name_ar text, category text, google_place_id text,
  lat double precision, lng double precision, distance_m double precision,
  indoor boolean, shaded boolean, avg_cost_qar integer, typical_visit_min integer, tags text[]
) language sql stable set search_path = public, extensions as $$
  select p.id, p.name_en, p.name_ar, p.category, p.google_place_id,
         st_y(p.location::geometry), st_x(p.location::geometry),
         st_distance(p.location, st_makepoint(p_lng, p_lat)::geography) as distance_m,
         p.indoor, p.shaded, p.avg_cost_qar, p.typical_visit_min, p.tags
  from public.places p
  where p.status = 'active'
    and st_dwithin(p.location, st_makepoint(p_lng, p_lat)::geography, least(p_radius_m, 80000))
    and (p_category is null or p.category = p_category)
    and (p_indoor is null or p.indoor = p_indoor)
  order by distance_m
  limit least(p_limit, 50);
$$;

-- Atomic per-user rate limit (service role use from edge functions)
create or replace function public.hit_rate_limit(p_user uuid, p_bucket text, p_window_s integer, p_max integer)
returns boolean language plpgsql security definer set search_path = public as $$
declare w timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_s) * p_window_s); c integer;
begin
  insert into rate_limits(user_id, bucket, window_start, count) values (p_user, p_bucket, w, 1)
  on conflict (user_id, bucket, window_start) do update set count = rate_limits.count + 1
  returning count into c;
  return c <= p_max;
end $$;
revoke execute on function public.hit_rate_limit from anon, authenticated;

-- Retention (PDPPL data minimisation): chat 90 days, trip pings 30 days, caches when expired
create or replace function public.run_retention() returns void language sql security definer set search_path = public as $$
  delete from chat_messages where created_at < now() - interval '90 days';
  delete from chat_sessions s where created_at < now() - interval '90 days' and not exists (select 1 from chat_messages m where m.session_id = s.id);
  update trips set last_lat = null, last_lng = null where coalesce(ended_at, last_ping_at) < now() - interval '30 days';
  delete from api_cache where expires_at < now();
  delete from rate_limits where window_start < now() - interval '2 days';
  update offers set status = 'expired' where status = 'published' and ends_at < now();
$$;
revoke execute on function public.run_retention from anon, authenticated;
