# Deploy guide (your own VPS)

Manglish: Ee steps order-il cheythaal mathi. Ellam ningalude VPS-il aanu: database, API, admin panel, HTTPS, backup. Firebase-o Supabase-o venda. Keys ellam VPS-ile `.env` file-il mathram, app-il idaruthu.

## What runs on the VPS

| Container | What it does |
|---|---|
| `db` | PostgreSQL 17 + PostGIS ("near me" search). Not open to the internet. |
| `api` | Node.js API: login, Wayla chat, plans, trip mode, flights, offers, admin. Runs database migrations on start. |
| `worker` | Scheduled jobs: trip watchdog (2 min), Weekend Drop (Thu 5 PM Doha), fare alerts (8 AM), auto-discover (6 AM), places refresh (weekly), data cleanup (daily). |
| `admin` | Admin panel (Next.js). |
| `caddy` | HTTPS with free Let's Encrypt certificates, renewed automatically. |
| `backup` | Daily `pg_dump` into `./backups`, keeps 14 days. Copy these off the server sometimes. |

## 1. VPS

- Ubuntu 22.04 or 24.04, **2 GB RAM minimum** (4 GB recommended), 20 GB disk.
- A domain. Make two DNS **A records** pointing to the VPS IP, for example `api.yourdomain.com` and `admin.yourdomain.com`.
- Open ports 80 and 443 only (and SSH). Example with ufw:
  ```bash
  sudo ufw allow OpenSSH && sudo ufw allow 80 && sudo ufw allow 443 && sudo ufw enable
  ```
- Install Docker: https://docs.docker.com/engine/install/ubuntu/

## 2. Keys

| Key | Where | Notes |
|---|---|---|
| `GEMINI_API_KEY` | Google AI Studio | Wayla's brain. Free tier works; Google Search grounding needs billing. If your key has no Search quota set `GEMINI_SEARCH=off`. |
| `GOOGLE_MAPS_API_KEY` | Google Cloud: enable Places API (New), Routes API, Weather API | Restrict the key to those 3 APIs and to your VPS IP. Set a budget alert. |
| `GROQ_API_KEY` | console.groq.com/keys | Wayla chat + voice (replaces Gemini when set). Test: `docker compose exec api npm run llm-test`. |
| `TAVILY_API_KEY` | app.tavily.com (free 1,000 searches/month, no card) | Auto-discover of events/offers and "offers from the web". Results only keep links that really came from the search; all land as drafts for admin approval. |
| `TRAVELPAYOUTS_TOKEN` + `TRAVELPAYOUTS_MARKER` | Travelpayouts (free), Aviasales program | Flights home and fare alerts. |

## 3. Start everything

```bash
git clone https://github.com/nihal8547/Travel-Campanian.git && cd Travel-Campanian
cp .env.example .env
nano .env        # domains, keys; make POSTGRES_PASSWORD and JWT_SECRET with: openssl rand -hex 32
docker compose up -d --build
docker compose ps                    # all "Up", api "healthy"
curl https://api.yourdomain.com/health
```

Create your admin login (12+ character password):
```bash
docker compose exec api npm run create-admin -- you@example.com 'your-long-password'
```
Open `https://admin.yourdomain.com`, sign in, then **Places → Seed Qatar basics** and **Dashboard → Auto-discover → Run now**. Approve the drafts.

## 4. Update to a new version

```bash
git pull && docker compose up -d --build     # migrations run automatically
```

## 5. Restore a backup

```bash
docker compose exec -T db pg_restore -U wayla -d wayla --clean --if-exists < backups/wayla-YYYY-MM-DD.dump
```

## 6. Mobile app

1. Put your API address in `apps/mobile/app.json` → `expo.extra.apiUrl` (now `https://api.nihalbabu.in`). It must be **https**.
2. Bump `expo.version` and `expo.android.versionCode`, push to GitHub.
3. Build on Expo (EAS): `preview` profile = APK to test, `production` = .aab for Play.

### Push notifications (one-time)
Android only delivers push through Google's FCM service; every Android app works this way. We do **not** use the Firebase SDK, Firebase login or Firebase database. You only need an FCM key once:
1. In the Firebase console create a project and add an Android app with package `qa.wayla.app`. Download `google-services.json`, put it in `apps/mobile/`, and add `"googleServicesFile": "./google-services.json"` under `expo.android` in `app.json`.
2. In Firebase: Project settings → Service accounts → generate a key. Upload it in expo.dev → project → Credentials → Android → FCM V1.

Without this step the app still works and every notification appears in the in-app **Notifications inbox**; only the phone pop-up is missing.

Before Production: complete everything in [PLAY_STORE_COMPLIANCE.md](PLAY_STORE_COMPLIANCE.md).

## 7. Privacy policy and delete-account page
Turn on GitHub Pages for this repo (Settings → Pages → `main` / `/docs`). The app links to `/privacy` and `/delete-account`.

## Security notes
- The database has no public port. Only the API container reaches it.
- Passwords are stored as scrypt hashes. Login tokens expire after 15 minutes; refresh tokens rotate on every use and a reused token signs the user out everywhere.
- Logins are rate limited per IP and per email.
- Keep the VPS updated: `sudo apt update && sudo apt upgrade` monthly.
