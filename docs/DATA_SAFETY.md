# Play Console → Data safety answers (v1.0.0)

**Does the app collect or share user data?** Yes. **Encrypted in transit?** Yes (HTTPS). **Can users request deletion?** Yes, in app (Me → Delete my account) and on the web (`/delete-account`).

| Data type | Collected | Shared | Purpose | Optional? | Notes |
|---|---|---|---|---|---|
| Approximate location | Yes | Yes, with Google (Maps, Weather, Gemini) to answer requests | App functionality, personalisation | Optional (manual area instead) | Not stored long term |
| Precise location | Yes | Yes, with Google Routes for drive times | App functionality (trip mode) | Optional (only during a trip you start) | Last position kept per trip, cleared after 30 days |
| App interactions / in-app messages (chat with Wayla) | Yes | Yes, with Google Gemini (AI processing) | App functionality | Optional (Wayla can be turned off) | Deleted after 90 days |
| Audio (voice messages) | Yes | Yes, with Google Gemini for speech-to-text | App functionality | Optional | Processed and discarded, not stored |
| User IDs (account id), device push token | Yes | Expo / Google FCM to deliver notifications | App functionality | Required for push only | |
| Email (only if the user adds one) | Optional | No | Account management | Optional | |
| Crash logs / diagnostics | No in v1.0.0 | | | | Add if you enable Sentry later |

"Shared" here means processing by service providers on our behalf. Data is not sold and not used for ads.
