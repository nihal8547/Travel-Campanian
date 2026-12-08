// GET ?id=<google place id>&lang=en  -> live Google details + photo URLs (with attributions) + our overlay
import { admin, HttpError, json, rateLimit, requireUser, serve } from '../_shared/http.ts';
import { categoryOf, costPp, photoUri, placeDetails } from '../_shared/providers/google.ts';

serve(async (req) => {
  const user = await requireUser(req);
  await rateLimit(user.id, 'place', 3600, 120);
  const u = new URL(req.url);
  const id = u.searchParams.get('id');
  if (!id) throw new HttpError(400, 'missing_id');
  const lang = u.searchParams.get('lang') === 'ar' ? 'ar' : 'en';
  const p = await placeDetails(id, lang);
  if (!p) throw new HttpError(404, 'not_found');
  const photos = await Promise.all((p.photos ?? []).slice(0, 4).map(async (ph) => ({ url: await photoUri(ph.name, 1000), by: ph.authorAttributions?.[0]?.displayName, byUrl: ph.authorAttributions?.[0]?.uri })));
  const { data: overlay } = await admin().from('places').select('id,indoor,shaded,family_friendly,tags,description_en,description_ar,typical_visit_min,last_verified_at').eq('google_place_id', id).maybeSingle();
  return json({
    googlePlaceId: p.id, name: p.displayName?.text, address: p.formattedAddress, category: categoryOf(p), rating: p.rating, ratingCount: p.userRatingCount, costQarPp: costPp(p),
    openNow: p.currentOpeningHours?.openNow, hours: p.regularOpeningHours?.weekdayDescriptions ?? [], location: p.location, mapsUrl: p.googleMapsUri, summary: p.editorialSummary?.text,
    goodForChildren: p.goodForChildren, wheelchair: p.accessibilityOptions?.wheelchairAccessibleEntrance,
    photos: photos.filter((x) => x.url), attribution: 'Google Maps', overlay,
  });
});
