# Wayla mobile (Expo SDK 58)

Light client: no map SDK, no heavy UI kit. All logic and Google calls live in the self-hosted API (`backend/`). Set `expo.extra.apiUrl` in app.json.

```bash
cp .env.example .env
npm install
npx expo start            # Expo Go works for most screens; trip foreground service needs a dev build
npx tsc --noEmit
```

- Version: `app.json` → `expo.version` 1.1.0, `android.versionCode` 2. Bump both every release.
- Package id: `qa.wayla.app` (change before the first Play upload if you prefer another; it cannot change after).
- Screens: `src/app` (Home, Wayla chat, Trip, Explore, Me, onboarding, location disclosure, flights, place, plan, privacy).
- Strings: `src/lib/i18n.ts` (English, Arabic RTL, Manglish).
