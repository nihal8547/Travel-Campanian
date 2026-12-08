// Live web search for auto-discover and "offers from the web".
// Option 1 (works with Groq): Tavily search API (free 1,000 searches/month, no card) -> the AI only reads those results
//   and must cite one of their URLs; any item whose link is not in the results is dropped, so nothing is invented.
// Option 2: Gemini with Google Search grounding (when GEMINI_SEARCH is on and Gemini is the chat model).
import { generate, textOf } from './gemini.ts';

export interface WebResult { title: string; url: string; content: string; published?: string | null }

export const hasWebSearch = () => !!process.env.TAVILY_API_KEY || (!process.env.GROQ_API_KEY && !!process.env.GEMINI_API_KEY && process.env.GEMINI_SEARCH !== 'off');

export async function tavilySearch(query: string, opts: { topic?: 'general' | 'news'; max?: number; timeRange?: 'day' | 'week' | 'month'; domains?: string[] } = {}): Promise<WebResult[]> {
  const res = await fetch(`${(process.env.TAVILY_BASE_URL || 'https://api.tavily.com').replace(/\/$/, '')}/search`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.TAVILY_API_KEY}` },
    body: JSON.stringify({
      query, topic: opts.topic ?? 'general', search_depth: 'basic', max_results: opts.max ?? 8,
      ...(opts.topic === 'news' ? {} : { country: 'qatar' }),
      ...(opts.timeRange ? { time_range: opts.timeRange } : {}),
      ...(opts.domains?.length ? { include_domains: opts.domains } : {}),
      include_published_date: true,
    }),
  });
  if (!res.ok) throw new Error(`tavily ${res.status} ${(await res.text()).slice(0, 160)}`);
  const r = (await res.json()) as { results?: { title?: string; url?: string; content?: string; published_date?: string | null }[] };
  return (r.results ?? []).filter((x) => x.url?.startsWith('https://')).map((x) => ({ title: x.title ?? '', url: x.url!, content: (x.content ?? '').slice(0, 700), published: x.published_date ?? null }));
}

const parseJsonArray = <T>(text: string): T[] => {
  const raw = text.replace(/^```(json)?/m, '').replace(/```\s*$/m, '').trim();
  const start = raw.indexOf('['), end = raw.lastIndexOf(']');
  try { const v = JSON.parse(start >= 0 && end > start ? raw.slice(start, end + 1) : raw); return Array.isArray(v) ? v : []; } catch { return []; }
};

/**
 * Ask the AI to turn live web results into a JSON list. `urlField` names the field that must hold a source link;
 * items whose link is not one of the real search results are removed.
 */
export async function webFind<T extends Record<string, unknown>>(task: string, queries: string[], urlField: keyof T & string, opts: { topic?: 'general' | 'news'; timeRange?: 'day' | 'week' | 'month'; domains?: string[] } = {}):
  Promise<{ items: T[]; grounded: boolean; via: 'tavily' | 'gemini' | 'none'; searchSuggestionsHtml?: string }> {
  if (process.env.TAVILY_API_KEY) {
    const seen = new Map<string, WebResult>();
    for (const q of queries) for (const r of await tavilySearch(q, { ...opts, max: 8 }).catch(() => [])) if (!seen.has(r.url)) seen.set(r.url, r);
    if (!seen.size) return { items: [], grounded: false, via: 'tavily' };
    const list = [...seen.values()].slice(0, 24);
    const ctx = list.map((r, i) => `[${i + 1}] ${r.title}\nURL: ${r.url}${r.published ? `\nPublished: ${r.published}` : ''}\n${r.content}`).join('\n\n');
    const g = await generate({ temperature: 0.1, contents: [{ role: 'user', parts: [{ text: `${task}\n\nUse ONLY the search results below. Copy "${urlField}" exactly from a result URL. If a detail (date, time, price) is not in the results, leave it out. If nothing fits, return [].\n\nSEARCH RESULTS:\n${ctx}` }] }] });
    const allowed = new Set(list.map((r) => r.url));
    const items = parseJsonArray<T>(textOf(g.content)).filter((x) => typeof x?.[urlField] === 'string' && allowed.has(x[urlField] as string));
    return { items, grounded: true, via: 'tavily' };
  }
  if (!process.env.GROQ_API_KEY && process.env.GEMINI_API_KEY && process.env.GEMINI_SEARCH !== 'off') {
    const r = await generate({ googleSearch: true, temperature: 0.1, contents: [{ role: 'user', parts: [{ text: task }] }] });
    const grounded = r.grounding.sources.length > 0;
    return { items: grounded ? parseJsonArray<T>(textOf(r.content)).filter((x) => typeof x?.[urlField] === 'string' && (x[urlField] as string).startsWith('https://')) : [], grounded, via: 'gemini', searchSuggestionsHtml: r.grounding.searchSuggestionsHtml };
  }
  return { items: [], grounded: false, via: 'none' };
}
