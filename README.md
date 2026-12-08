# Travel-Campanian · Wayla

**Wayla** is a Qatar-first travel and weekend companion. You chat with Wayla (text or voice), she checks **live** Google data (places, reviews, opening hours, traffic, weather), builds a plan, **verifies it up to 3 times**, and you approve it. In trip mode the app marks stops as **Covered** and re-plans live when you stay longer or miss a leave time. Also: Qatar events, verified offers with a Thursday **Weekend Drop**, and **flights home** with fare alerts.

> Manglish: Frontend light aanu (4 MB bundle, map SDK illa). Ella heavy pani backend-il aanu: Supabase database + Edge Functions. Data mostly Google-il ninnu auto aayi varum; admin panel-il approve cheythaal mathi.

**Version:** 1.0.0 (Android versionCode 1) · see [CHANGELOG.md](CHANGELOG.md)

## What is inside

| Folder | What it is |
|---|---|
| `apps/mobile` | Expo SDK 58 app (React Native 0.88, Expo Router). Package `qa.wayla.app`, targets Android 16 (API 36). |
| `apps/admin` | Next.js 16 admin panel: Google import, approve auto-found events and offers, reports, AI illustrations. |
| `supabase/migrations` | PostgreSQL + PostGIS schema, row level security on every table, cron jobs. |
| `supabase/functions` | Deno Edge Functions: Wayla chat, plan verify, trip mode, flights, offers, discovery, push. |
| `supabase/functions/_shared/planner` | The rules engine (pure TypeScript, unit tested): timeline, 3-round verification, trip detection, live re-plan. |
| `docs/` | Deploy guide, Play Store compliance, Data safety answers, privacy policy, API sources and costs. |

## How it works

```
Phone (Expo)  ──►  Supabase Edge Functions  ──►  Google Gemini (Wayla's brain, Search grounding, voice, images)
   light UI          rules engine verifies     ──►  Google Places API (New), Routes API, Weather API
   trip pings        rate limits, consent      ──►  Travelpayouts / Aviasales (flights; Google has no flights API)
                     Postgres + PostGIS        ──►  Expo Push (notifications)
```

- **Gemini drafts, our code decides.** Wayla calls tools; the server builds every card from real tool data and the planner verifies open hours, 4.0+ ratings with 100+ reviews, heat (feels-like 38°C+ outdoors gets swapped indoors), traffic and budget, up to 3 rounds. The user approves before a plan is final.
- **Never shown as Gemini.** Wayla is the app's own assistant. Google Search results show Google's required search suggestion and source links.
- **Google data is fetched live and not stored** (Google Maps terms). We store Google place IDs and our own tags only.

## Quick start (developer)

```bash
npm install && npm test                       # 20 planner tests
cd apps/mobile && npm install && cp .env.example .env && npx expo start
cd apps/admin && npm install && cp .env.example .env.local && npm run dev
```

Full setup, keys and Play Store release: **[docs/DEPLOY.md](docs/DEPLOY.md)**. Policy checklist: **[docs/PLAY_STORE_COMPLIANCE.md](docs/PLAY_STORE_COMPLIANCE.md)**.

## Versioning

Semantic versioning. For every Play release bump **both** `expo.version` (e.g. 1.0.1) and `expo.android.versionCode` (+1) in `apps/mobile/app.json`, and add a CHANGELOG entry.
