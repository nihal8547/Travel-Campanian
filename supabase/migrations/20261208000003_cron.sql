-- Scheduled jobs. Needs Vault secrets 'project_url' and 'cron_secret' (see docs/DEPLOY.md).
create extension if not exists pg_cron;
create extension if not exists pg_net;

create or replace function public.call_function(fn text, body jsonb default '{}'::jsonb) returns bigint
language sql security definer set search_path = public, vault as $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/' || fn,
    headers := jsonb_build_object('Content-Type','application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    body := body,
    timeout_milliseconds := 20000);
$$;
revoke execute on function public.call_function from anon, authenticated;

-- Trip watchdog: missed leave times / overstays, every 2 minutes (backup to on-device checks)
select cron.schedule('trip-watchdog', '*/2 * * * *', $$ select public.call_function('trip-watchdog') $$);
-- Weekend Drop: Thursday 14:00 UTC = 17:00 Doha
select cron.schedule('weekend-drop', '0 14 * * 4', $$ select public.call_function('weekend-drop') $$);
-- Fare alerts: daily 05:00 UTC = 08:00 Doha
select cron.schedule('fare-alerts', '0 5 * * *', $$ select public.call_function('fare-alerts') $$);
-- Retention: daily 00:30 UTC
select cron.schedule('retention', '30 0 * * *', $$ select public.run_retention() $$);
-- Auto-discovery from Google Search grounding (drafts for admin approval): daily 03:00 UTC
select cron.schedule('discover', '0 3 * * *', $$ select public.call_function('discover') $$);
-- Places sync: refresh lat/lng from Google (must not be older than 30 days), weekly
select cron.schedule('places-sync', '0 2 * * 0', $$ select public.call_function('places-sync', '{"mode":"refresh"}') $$);
