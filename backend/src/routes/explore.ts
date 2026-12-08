// Flights home, offers, live place details.
import type { FastifyInstance } from 'fastify';
import { sql } from '../db.ts';
import { cached, HttpError, rateLimit, requireUser, str } from '../http.ts';
import { cheapestFares, toIata } from '../providers/flights.ts';
import { generate, textOf } from '../providers/gemini.ts';
import { categoryOf, costPp, photoUri, placeDetails } from '../providers/google.ts';

export async function exploreRoutes(app: FastifyInstance) {
  // GET /flights?to=Kochi&month=2027-01[&from=DOH&direct=1] -> recent cheapest fares (cached 6 h)
  app.get('/flights', async (req) => {
    const user = await requireUser(req);
    await rateLimit(user.id, 'flights', 3600, 30);
    const q = req.query as Record<string, string | undefined>;
    const origin = toIata(q.from ?? 'DOH');
    const dest = toIata(q.to ?? '');
    const month = q.month ?? '';
    if (!origin || !dest || !/^\d{4}-\d{2}$/.test(month)) throw new HttpError(400, 'bad_query');
    const direct = q.direct === '1';
    const fares = await cached(`fares:${origin}:${dest}:${month}:${direct}`, 6 * 3600, () => cheapestFares({ origin, destination: dest, month, direct, limit: 30 }));
    const byDay: Record<string, number> = {};
    for (const f of fares) { const d = f.departAt.slice(0, 10); byDay[d] = Math.min(byDay[d] ?? Infinity, f.priceQar); }
    return { origin, destination: dest, month, fares, byDay, disclaimer: 'Recent fares from our partner. Prices can change; the final price is on the partner site.' };
  });

  // GET /offers?q=brunch&category=food[&web=1]. Verified offers first; web=1 adds Google Search results labelled "from the web".
  app.get('/offers', async (req) => {
    const user = await requireUser(req);
    const q = req.query as Record<string, string | undefined>;
    const qtext = str(q.q).replace(/[%_\\,()]/g, '').slice(0, 80);
    const cat = q.category || null;
    const like = qtext ? `%${qtext}%` : null;
    const verified = await sql`select id, title, description, merchant_name, place_id, category, discount_text, min_price_qar, ends_at, url, source_type, source_url,
        (select storage_path from media m where m.target_type = 'offer' and m.target_id = o.id::text) as image_path
      from offers o where status = 'published' and ends_at > now() ${cat ? sql`and category = ${cat}` : sql``}
        ${like ? sql`and (title ilike ${like} or merchant_name ilike ${like})` : sql``}
      order by ends_at limit 30`;

    let web: { title: string; merchant: string; detail: string; url: string }[] = [];
    let searchSuggestionsHtml: string | null = null;
    if (q.web === '1') {
      const [p] = await sql`select ai_consent_at from profiles where id = ${user.id}`;
      if (p?.ai_consent_at) {
        await rateLimit(user.id, 'offers_web', 3600, 10);
        const res = await cached(`offers-web:${cat ?? ''}:${qtext.toLowerCase()}:${new Date().toISOString().slice(0, 10)}`, 6 * 3600, async () => {
          const r = await generate({
            googleSearch: true, temperature: 0.2,
            contents: [{ role: 'user', parts: [{ text: `Find current public deals and offers in Qatar ${qtext ? `for "${qtext}"` : ''} ${cat ? `in category ${cat}` : ''} valid this week. Return ONLY a JSON array (max 6) of {"title","merchant","detail","url"} using real URLs from your search results. If unsure an offer is still valid, leave it out.` }] }],
          });
          const raw = textOf(r.content).replace(/^```json|```$/g, '').trim();
          let items: { title: string; merchant: string; detail: string; url: string }[] = [];
          try { items = JSON.parse(raw); } catch { items = []; }
          // Only trust web offers when Search grounding actually ran (needs a key with Search quota)
          if (!r.grounding.sources.length) items = [];
          return { items: items.filter((i) => i.url && /^https:\/\//.test(i.url)).slice(0, 6), html: r.grounding.searchSuggestionsHtml ?? null };
        }).catch(() => ({ items: [], html: null }));
        web = res.items;
        searchSuggestionsHtml = res.html;
      }
    }
    return { verified, web, webLabel: 'From the web, please check before you go', searchSuggestionsHtml };
  });

  // GET /places/:id?lang=en -> live Google details + photo URLs (with attributions) + our overlay
  app.get('/places/:id', async (req) => {
    const user = await requireUser(req);
    await rateLimit(user.id, 'place', 3600, 120);
    const id = (req.params as { id: string }).id;
    if (!/^[A-Za-z0-9_-]{10,300}$/.test(id)) throw new HttpError(400, 'bad_id');
    const lang = (req.query as { lang?: string }).lang === 'ar' ? 'ar' : 'en';
    const p = await placeDetails(id, lang);
    if (!p) throw new HttpError(404, 'not_found');
    const photos = await Promise.all((p.photos ?? []).slice(0, 4).map(async (ph) => ({ url: await photoUri(ph.name, 1000), by: ph.authorAttributions?.[0]?.displayName, byUrl: ph.authorAttributions?.[0]?.uri })));
    const [overlay] = await sql`select id, indoor, shaded, family_friendly, tags, description_en, description_ar, typical_visit_min, last_verified_at from places where google_place_id = ${id}`;
    return {
      googlePlaceId: p.id, name: p.displayName?.text, address: p.formattedAddress, category: categoryOf(p), rating: p.rating, ratingCount: p.userRatingCount, costQarPp: costPp(p),
      openNow: p.currentOpeningHours?.openNow, hours: p.regularOpeningHours?.weekdayDescriptions ?? [], location: p.location, mapsUrl: p.googleMapsUri, summary: p.editorialSummary?.text,
      goodForChildren: p.goodForChildren, wheelchair: p.accessibilityOptions?.wheelchairAccessibleEntrance,
      photos: photos.filter((x) => x.url), attribution: 'Google Maps', overlay: overlay ?? null,
    };
  });
}
