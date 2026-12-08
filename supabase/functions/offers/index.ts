// GET ?q=brunch&category=food[&web=1]
// Verified offers from our table first. With web=1, Google Search grounding adds public offers, clearly labelled "from the web".
import { admin, cached, json, rateLimit, requireUser, serve } from '../_shared/http.ts';
import { generate, textOf } from '../_shared/providers/gemini.ts';

serve(async (req) => {
  const user = await requireUser(req);
  const u = new URL(req.url);
  const qtext = (u.searchParams.get('q') ?? '').replace(/[%,()]/g, '').slice(0, 80);
  const cat = u.searchParams.get('category');
  let q = admin().from('offers').select('id,title,description,merchant_name,place_id,category,discount_text,min_price_qar,ends_at,url,source_type,source_url').eq('status', 'published').gt('ends_at', new Date().toISOString()).order('ends_at').limit(30);
  if (cat) q = q.eq('category', cat);
  if (qtext) q = q.or(`title.ilike.%${qtext}%,merchant_name.ilike.%${qtext}%`);
  const { data: verified } = await q;

  let web: { title: string; merchant: string; detail: string; url: string }[] = [];
  let searchSuggestionsHtml: string | null = null;
  if (u.searchParams.get('web') === '1') {
    const { data: p } = await admin().from('profiles').select('ai_consent_at').eq('id', user.id).single();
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
        const allowed = new Set(r.grounding.sources.map((s) => new URL(s.uri).host));
        return { items: items.filter((i) => i.url && /^https:\/\//.test(i.url)).slice(0, 6), html: r.grounding.searchSuggestionsHtml ?? null, hostsOk: allowed.size > 0 };
      });
      web = res.items;
      searchSuggestionsHtml = res.html;
    }
  }
  return json({ verified: verified ?? [], web, webLabel: 'From the web, please check before you go', searchSuggestionsHtml });
});
