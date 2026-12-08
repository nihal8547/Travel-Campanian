# Changelog

## 1.3.0 (versionCode 4) · 2026-12-08
- Wayla chat rebuilt for real time: answers stream word by word (`POST /chat/stream`, NDJSON), live steps ("🌦️ Checking the weather", "🚗 Checking traffic"), cards appear as each check finishes. First line always answers the exact question.
- Live data without a Google key: real weather from MET Norway (free, credit shown), Doha rush-hour traffic estimates clearly labelled. Every chat starts with live "now" weather.
- Plans and distances always from the user's live location (or a start point they name), never a guessed centre.
- Live location while the app is open (foreground watcher, pauses in background; no background tracking). Home shows your live area.
- Animations everywhere: springy buttons with haptics, slide transitions, staggered card entrances, floating mascot, animated chips and cards in chat.
- New Sign up / Sign in: name + mobile (country code) + email + password with show/hide, strength meter, inline checks. Sign in with email OR mobile.
- New Me tab: profile header (avatar, name, mobile, email, plans/chats count), Edit profile, grouped settings.
- Explore: auto-found events and offers shown straight away with "Found online" label + source link; admin approval marks them Verified. Discovery runs twice a day and on the first Explore visit after 12 h. "Flights home" removed from the app.
- Admin: Users tab (name, mobile, email, type, joined, last active, device, questions, plans), search, filters, user detail, block/unblock, CSV export; more dashboard numbers; blue theme.
- Fixes: text overflow in route/location and plan cards.

## 1.2.0 (versionCode 3) · 2026-12-08
Fixes and polish from the 1.1.0 phone test.
- Android back button now goes to the previous screen (other tabs go back to Home); only Home closes the app.
- Chat box moves up above the keyboard; the bottom bar hides while typing.
- "Wayla is typing…" bubble with animated dots.
- Tap-to-choose suggestions: when Wayla asks you to choose (e.g. Culture / Outdoor / Food), the options show as buttons. You can still type.
- Wayla replies are short: one line plus up to 4 icon bullets, names in bold. No more walls of text.
- Wayla checks weather, traffic and best spots together and answers in one reply.
- Guests get 2 free Wayla questions, then sign in / sign up (checked on the server too; `GUEST_FREE_CHATS`).
- New blue theme and app icon; redesigned Home: location bar, notifications bell, mood row (Beach, Food, Culture…), quick-start grid, events this week, running-trip banner, "Try asking" ideas.
- History: "My plans" and past Wayla chats in one screen (Home, Trip, Profile and the clock button in chat). Tap to reopen; "+" starts a new chat.
- Wayla can search the web live while answering (Tavily `web_search` tool, cached 6 h, 15 searches per user per hour) and shows the links as sources.

## 1.1.0 (versionCode 2) · 2026-12-08
Backend moved to your own VPS. No Supabase, no Firebase.
- New self-hosted backend (`backend/`): Node.js API + PostgreSQL/PostGIS + scheduled-jobs worker, all features kept.
- Own login: guest account on first launch, optional email + password, rotating refresh tokens stored in the phone keystore, rate-limited sign-in.
- One-command VPS setup with Docker Compose: HTTPS (Caddy, Let's Encrypt), daily database backups.
- Notifications: Expo push plus a new in-app Notifications inbox (works even when push is off).
- New screens: Account (add email, sign in, change password, sign out) and Notifications.
- Admin panel signs in to the new API; admins are created with `npm run create-admin`.
- AI provider: Groq (GROQ_API_KEY, openai/gpt-oss-120b + Whisper for voice) or Gemini. `npm run llm-test` checks it from the server. Auto-discover uses live web search (Tavily, free tier, works with Groq; or Gemini + Google Search) and keeps only links that came from the search, so it never invents events.

## 1.0.0 (versionCode 1) · 2026-12-08
First build.
- Wayla chat (text + voice) with live Google checks: places, ratings, hours, traffic, weather; Google Search with sources.
- Plan builder with 3-round verification and user approval.
- Trip mode: auto "Covered" stops, overstay / missed-leave detection, 2-3 re-plan options, undo, push reminders.
- Events (verified + auto-discovered drafts), offers (verified first, web labelled), Weekend Drop push (opt-in, max 2/week).
- Flights home (Aviasales partner fares, price-by-day strip) and fare alerts.
- English, Arabic (RTL), Manglish. Clean minimal theme, one line-icon set.
- Admin panel: Google Places import, approve drafts, reports, AI illustrations.
- Privacy: AI consent before first chat, prominent location disclosure, in-app data export and account deletion, 90-day chat retention.
