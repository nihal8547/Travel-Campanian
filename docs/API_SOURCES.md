# Data sources, free limits and rules

Nihal asked for Google APIs and free tiers everywhere. This is what is used and the honest limits (checked 2026-12-08).

| Need | Source | Free part | Notes |
|---|---|---|---|
| Wayla's brain, web answers, voice to text | **Google Gemini API** (`GEMINI_MODEL`) + Grounding with Google Search | Free tier with rate limits in AI Studio; paid beyond | Search grounding must show Google's search suggestion + source links under the answer (done in app). User data to AI only after consent (Play User Data policy, July 2026). |
| Places, ratings, hours, photos | **Google Places API (New)** | Monthly free calls per SKU: Essentials 10,000, Pro 5,000, Enterprise 1,000 | Field masks keep calls cheap. Do **not** store Google content; only place IDs forever and lat/lng max 30 days (weekly `places-sync` refresh). Show photo author attribution. |
| Drive time and traffic | **Google Routes API** (Compute Routes, traffic aware) | 10,000 Essentials / 5,000 Pro per month | Google public transit data for Qatar is **not confirmed**; app falls back to Karwa / Moovit. |
| Weather, heat | **Google Weather API** | Essentials monthly free cap | Hourly forecast, feels-like temperature. |
| AI illustrations | **Gemini image (Nano Banana)** `gemini-3.1-flash-image` | **Paid per image**, no free tier stated | Admin only, generate once, label "AI illustration". Real places use live Google photos instead. |
| Flight prices | **Travelpayouts → Aviasales Data API** | Free affiliate program, you earn commission | **Google has no public flights API** (QPX closed 2018) and scraping Google Flights / Skyscanner breaks their terms. Fares are recent cached prices: app says "can change, book on partner". |
| Events | Our verified table + daily Gemini Search discovery → admin approves | Free | No public Visit Qatar calendar API. |
| Offers | Our verified table + Gemini Search (labelled "from the web") | Free | Talabat, Snoonu, ENTERTAINER have no public API; scraping not allowed. Partnerships later. |
| Push | Expo Push (Android delivery via Google FCM key only, no Firebase SDK) + in-app inbox | Free | |
| Database, login, API, jobs | Own VPS (Docker: PostgreSQL/PostGIS, Node.js, Caddy) | VPS cost only (2-4 GB RAM, about USD 5-12/month) | |

**Cost guard rails in code:** per-user rate limits (chat 40/hour, voice 60/hour, places 120/hour), photos only for top 3 results, Google calls never cached (terms) but non-Google data cached (fares 6 h).
