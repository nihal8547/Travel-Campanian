// Google Gemini API (generateContent). Model ids are secrets so they can be upgraded without a release.
// Gemini 3+ can combine Google Search grounding with our own function tools in one request.
import { CONFIG, env } from '../env.ts';

export type Part =
  | { text: string; thought?: boolean; thoughtSignature?: string }
  | { functionCall: { name: string; args: Record<string, unknown>; id?: string }; thoughtSignature?: string }
  | { functionResponse: { name: string; response: Record<string, unknown>; id?: string } }
  | { inlineData: { mimeType: string; data: string } };
export interface Content { role: 'user' | 'model'; parts: Part[] }
export interface FunctionDecl { name: string; description: string; parameters: Record<string, unknown> }

export interface Grounding {
  searchSuggestionsHtml?: string; // must be displayed when present (Google Search grounding terms)
  sources: { title: string; uri: string }[];
}

interface GenResponse {
  candidates?: { content?: Content; finishReason?: string; groundingMetadata?: { searchEntryPoint?: { renderedContent?: string }; groundingChunks?: { web?: { uri: string; title: string } }[] } }[];
  promptFeedback?: { blockReason?: string };
}

const BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

export async function generate(opts: {
  model?: string;
  system?: string;
  contents: Content[];
  functions?: FunctionDecl[];
  googleSearch?: boolean;
  json?: boolean;
  temperature?: number;
  responseModalities?: string[];
}): Promise<{ content: Content; grounding: Grounding; blocked?: string }> {
  const tools: Record<string, unknown>[] = [];
  if (opts.functions?.length) tools.push({ functionDeclarations: opts.functions });
  if (opts.googleSearch && Deno.env.get('GEMINI_SEARCH') !== 'off') tools.push({ googleSearch: {} });
  const body: Record<string, unknown> = {
    contents: opts.contents,
    generationConfig: {
      temperature: opts.temperature ?? 0.6,
      ...(opts.json ? { responseMimeType: 'application/json' } : {}),
      ...(opts.responseModalities ? { responseModalities: opts.responseModalities } : {}),
    },
    safetySettings: [
      { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
      { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
      { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_LOW_AND_ABOVE' },
      { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
    ],
  };
  if (tools.length) body.tools = tools;
  if (opts.system) body.systemInstruction = { parts: [{ text: opts.system }] };

  const post = () => fetch(`${BASE}/${opts.model ?? CONFIG.geminiModel()}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env('GEMINI_API_KEY') },
    body: JSON.stringify(body),
  });
  let res = await post();
  // Free-tier keys may have no Google Search grounding quota: degrade to our own tools only.
  if (res.status === 429 && opts.googleSearch) {
    const rest = tools.filter((t) => !('googleSearch' in t));
    if (rest.length) body.tools = rest; else delete body.tools;
    console.warn(JSON.stringify({ gemini: 'search_quota', fallback: 'no_search' }));
    res = await post();
  }
  if (res.status === 503) { await new Promise((r) => setTimeout(r, 1200)); res = await post(); }
  if (!res.ok) throw new Error(`gemini ${res.status} ${(await res.text()).slice(0, 200)}`);
  const r = (await res.json()) as GenResponse;
  if (r.promptFeedback?.blockReason) return { content: { role: 'model', parts: [] }, grounding: { sources: [] }, blocked: r.promptFeedback.blockReason };
  const c = r.candidates?.[0];
  const gm = c?.groundingMetadata;
  const seen = new Set<string>();
  const sources = (gm?.groundingChunks ?? []).flatMap((ch) => (ch.web && !seen.has(ch.web.uri) && seen.add(ch.web.uri) ? [{ title: ch.web.title, uri: ch.web.uri }] : []));
  return {
    content: c?.content ?? { role: 'model', parts: [] },
    grounding: { searchSuggestionsHtml: gm?.searchEntryPoint?.renderedContent, sources },
    blocked: c?.finishReason === 'SAFETY' ? 'SAFETY' : undefined,
  };
}

export const textOf = (c: Content) => c.parts.filter((p): p is { text: string; thought?: boolean } => 'text' in p && !(p as { thought?: boolean }).thought).map((p) => p.text).join('').trim();
export const callsOf = (c: Content) => c.parts.filter((p): p is { functionCall: { name: string; args: Record<string, unknown>; id?: string } } => 'functionCall' in p).map((p) => p.functionCall);

/** Speech to text for the mic button (Gemini audio understanding) */
export async function transcribe(base64: string, mimeType: string, langHint = 'en'): Promise<string> {
  const { content } = await generate({
    contents: [{ role: 'user', parts: [{ inlineData: { mimeType, data: base64 } }, { text: `Transcribe this voice message exactly. Language hint: ${langHint}. It may mix English with Malayalam, Hindi, Urdu or Arabic. Return only the transcript.` }] }],
    temperature: 0,
  });
  return textOf(content);
}

/** Gemini image ("Nano Banana") for illustrations. Returns base64 PNG. Paid per image; admin-only. */
export async function generateImage(prompt: string): Promise<{ data: string; mimeType: string } | null> {
  const { content } = await generate({
    model: CONFIG.geminiImageModel(),
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    responseModalities: ['IMAGE'],
    temperature: 0.8,
  });
  const img = content.parts.find((p): p is { inlineData: { mimeType: string; data: string } } => 'inlineData' in p);
  return img ? img.inlineData : null;
}
