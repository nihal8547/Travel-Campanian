// Scheduled jobs (replaces Supabase pg_cron). Runs as its own container so the API can scale separately.
// Times are UTC; Doha is UTC+3 all year.
import { Cron } from 'croner';
import { sql } from './db.ts';
import { tripWatchdog } from './jobs/trip.ts';
import { fareAlerts, retention, weekendDrop } from './jobs/notify.ts';
import { discover, placesSync } from './jobs/content.ts';

const running = new Set<string>();
function job(name: string, pattern: string, fn: () => Promise<unknown>) {
  new Cron(pattern, { timezone: 'UTC', protect: true }, async () => {
    if (running.has(name)) return;
    running.add(name);
    const t = Date.now();
    try {
      // advisory lock: safe even if two workers run by mistake
      const [l] = await sql`select pg_try_advisory_lock(hashtext(${name})) as ok`;
      if (!l.ok) return;
      try { console.log(JSON.stringify({ job: name, result: await fn(), ms: Date.now() - t })); } finally { await sql`select pg_advisory_unlock(hashtext(${name}))`; }
    } catch (e) {
      console.error(JSON.stringify({ job: name, error: String(e) }));
    } finally { running.delete(name); }
  });
}

job('trip-watchdog', '*/2 * * * *', tripWatchdog);
job('weekend-drop', '0 14 * * 4', weekendDrop);          // Thursday 17:00 Doha
job('fare-alerts', '0 5 * * *', fareAlerts);              // 08:00 Doha
job('discover', '0 3,15 * * *', discover);                // 06:00 + 18:00 Doha (about 14 web searches a day)
job('places-refresh', '0 2 * * 0', () => placesSync('refresh')); // weekly, keeps lat/lng under Google's 30-day limit
job('retention', '30 1 * * *', retention);
console.log(JSON.stringify({ worker: 'started', jobs: 6 }));

const stop = async () => { await sql.end({ timeout: 5 }); process.exit(0); };
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
