# Deploy guide (step by step)

Manglish: Ee steps order-il cheythaal mathi. Keys ellam **server secrets** aayi mathram vekkuka, app-il idaruthu.

## 1. Google Cloud (one project, billing on, free monthly caps apply)
Enable these APIs and create **two keys**:

| Key | APIs | Restrict to |
|---|---|---|
| `GOOGLE_MAPS_API_KEY` (server) | Places API (New), Routes API, Weather API | API restriction to those 3; no app restriction (used from Supabase servers) |
| `GEMINI_API_KEY` | Gemini API (Google AI Studio) | Gemini API only |

Set a **budget alert** in Google Cloud Billing (for example QAR 50) so nothing surprises you. See [API_SOURCES.md](API_SOURCES.md) for free caps.

## 2. Flights (free)
Join **Travelpayouts** (free) and connect the **Aviasales** program. Copy your API token and marker.

## 3. Supabase
1. Create a project (region close to Qatar, e.g. Middle East / Mumbai / Frankfurt).
2. Install the Supabase CLI, then from the repo root:
   ```bash
   supabase link --project-ref <ref>
   supabase db push                       # runs all migrations (schema, RLS, cron, areas)
   ```
3. Vault secrets for cron (SQL editor):
   ```sql
   select vault.create_secret('https://<ref>.supabase.co', 'project_url');
   select vault.create_secret('<long random string>', 'cron_secret');
   ```
4. Function secrets:
   ```bash
   supabase secrets set GEMINI_API_KEY=... GOOGLE_MAPS_API_KEY=... TRAVELPAYOUTS_TOKEN=... TRAVELPAYOUTS_MARKER=... CRON_SECRET=<same as vault> \
     GEMINI_MODEL=gemini-3.5-flash GEMINI_IMAGE_MODEL=gemini-3.1-flash-image MAX_CHAT_PER_HOUR=40
   supabase functions deploy
   ```
   Model ids change often: check https://ai.google.dev/gemini-api/docs/models and update `GEMINI_MODEL` without a new app release.
5. Auth: enable **Anonymous sign-ins** and Email. Turn on CAPTCHA (Turnstile) for anonymous sign-ins to stop abuse.

## 4. Admin panel
```bash
cd apps/admin && cp .env.example .env.local   # Supabase URL + anon key
npm install && npm run build && npm start      # or deploy to Vercel
```
Sign up with your email, then in SQL: `insert into admins (user_id) values ('<your user id>');`
Then **Places → Seed Qatar basics**, and **Dashboard → Auto-discover → Run now**. Approve drafts.

## 5. Mobile app and Play Store
```bash
cd apps/mobile
cp .env.example .env            # Supabase URL + anon key (public, protected by RLS)
npx eas-cli@latest login
npx eas-cli@latest init          # writes extra.eas.projectId into app.json (needed for push)
npx eas-cli@latest build -p android --profile preview      # APK to test on your phone
npx eas-cli@latest build -p android --profile production   # .aab for Play
npx eas-cli@latest submit -p android --profile production  # uploads to Internal testing as draft
```
Push on Android needs FCM: create a Firebase project, add the Android app `qa.wayla.app`, upload the FCM V1 service account key in EAS (`eas credentials`).

Before Production: complete everything in [PLAY_STORE_COMPLIANCE.md](PLAY_STORE_COMPLIANCE.md).

## 6. Host the privacy policy and delete-account page
Turn on GitHub Pages for this repo (Settings → Pages → `main` / `/docs`). The app links to `/privacy` and `/delete-account`.
