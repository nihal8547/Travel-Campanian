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
const GROQ_BASE = (process.env.GROQ_BASE_URL || 'https://api.groq.com/openai/v1').replace(/\/$/, '');

type GroqMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: { id: string; type: 'function'; function: { name: string; arguments: string } }[] }
  | { role: 'tool'; tool_call_id: string; content: string };

const TOOL_RESULT_MAX = Number(process.env.GROQ_TOOL_RESULT_MAX_CHARS || 3500);
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…(trimmed)` : s);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Main model first, then fallbacks (GROQ_FALLBACK_MODELS, comma separated). */
export function groqModels(): string[] {
  const main = process.env.GROQ_MODEL || 'openai/gpt-oss-120b';
  const fb = (process.env.GROQ_FALLBACK_MODELS ?? 'openai/gpt-oss-20b,qwen/qwen3.8-27b').split(',').map((x) => x.trim()).filter(Boolean);
  return [main, ...fb.filter((m) => m !== main)];
}
function retryAfterMs(res: Response): number {
  const h = res.headers.get('retry-after');
  const n = h ? Number(h) : NaN;
  return Number.isFinite(n) ? Math.max(500, n * 1000) : 3000;
}

async function generateWithGroq(opts: {
  model?: string;
  system?: string;
  contents: Content[];
  functions?: FunctionDecl[];
  json?: boolean;
  temperature?: number;
  onDelta?: (text: string) => void;
}): Promise<{ content: Content; grounding: Grounding; blocked?: string }> {
  const messages: GroqMessage[] = [];
  if (opts.system) messages.push({ role: 'system', content: opts.system });
  for (const c of opts.contents) {
    if (c.role === 'user') {
      const toolResponses = c.parts.filter((p): p is { functionResponse: { name: string; response: Record<string, unknown>; id?: string } } => 'functionResponse' in p);
      if (toolResponses.length) {
        for (const tr of toolResponses) {
          messages.push({ role: 'tool', tool_call_id: tr.functionResponse.id ?? tr.functionResponse.name, content: clip(JSON.stringify(tr.functionResponse.response), TOOL_RESULT_MAX) });
        }
      } else {
        const text = c.parts.filter((p): p is { text: string } => 'text' in p).map((p) => p.text).join('\n');
        if (text) messages.push({ role: 'user', content: text });
      }
    } else {
      const text = c.parts.filter((p): p is { text: string } => 'text' in p).map((p) => p.text).join('\n');
      const calls = c.parts.filter((p): p is { functionCall: { name: string; args: Record<string, unknown>; id?: string } } => 'functionCall' in p);
      if (calls.length) {
        messages.push({
          role: 'assistant',
          content: text || null,
          tool_calls: calls.map((fc, idx) => ({
            id: fc.functionCall.id ?? `${fc.functionCall.name}_${idx}`,
            type: 'function',
            function: { name: fc.functionCall.name, arguments: JSON.stringify(fc.functionCall.args ?? {}) },
          })),
        });
      } else if (text) {
        messages.push({ role: 'assistant', content: text });
      }
    }
  }

  const body: Record<string, unknown> = {
    messages,
    temperature: opts.temperature ?? 0.6,
    max_completion_tokens: Number(process.env.GROQ_MAX_OUTPUT_TOKENS || 1200),
    ...(opts.onDelta ? { stream: true } : {}),
    ...(opts.json ? { response_format: { type: 'json_object' } } : {}),
  };
  if (opts.functions?.length) {
    body.tools = opts.functions.map((f) => ({
      type: 'function',
      function: { name: f.name, description: f.description, parameters: f.parameters },
    }));
  }

  // Free tier = 8,000 tokens/minute PER MODEL. On 429 we move to the next model (each has its own limit),
  // and only wait when the last one is also busy and Groq says it frees up within a few seconds.
  const models = groqModels();
  const post = (model: string) => fetch(`${GROQ_BASE}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env('GROQ_API_KEY')}` },
    // gpt-oss: low reasoning effort keeps hidden "thinking" tokens (which count toward the limit) small
    body: JSON.stringify({ ...body, model, ...(model.startsWith('openai/gpt-oss') ? { reasoning_effort: process.env.GROQ_REASONING_EFFORT || 'low' } : {}) }),
  });
  let res: Response | undefined;
  let last429 = '';
  for (let i = 0; i < models.length; i++) {
    res = await post(models[i]);
    if (res.status === 503) { await sleep(1200); res = await post(models[i]); }
    if (res.status !== 429) break;
    const wait = retryAfterMs(res);
    last429 = (await res.text().catch(() => '')).slice(0, 200);
    if (i === models.length - 1 && wait <= 6000) { await sleep(wait); res = await post(models[i]); }
  }
  if (!res!.ok) throw new Error(`groq ${res!.status} ${res!.bodyUsed ? last429 : (await res!.text()).slice(0, 200)}`);
  res = res!;
  if (opts.onDelta) return readGroqStream(res, opts.onDelta);
  const r = (await res.json()) as {
    choices?: { message?: { content?: string | null; tool_calls?: { id: string; function: { name: string; arguments: string } }[] } }[];
  };
  const msg = r.choices?.[0]?.message;
  const parts: Part[] = [];
  if (msg?.content) parts.push({ text: msg.content });
  for (const tc of msg?.tool_calls ?? []) {
    let args: Record<string, unknown> = {};
    try { args = JSON.parse(tc.function.arguments || '{}'); } catch { args = {}; }
    parts.push({ functionCall: { name: tc.function.name, args, id: tc.id } });
  }
  return { content: { role: 'model', parts }, grounding: { sources: [] } };
}

/** Reads Groq's server-sent events: text pieces go to onDelta as they arrive, tool calls are stitched together. */
async function readGroqStream(res: Response, onDelta: (t: string) => void): Promise<{ content: Content; grounding: Grounding }> {
  const reader = res.body!.getReader();
  const dec = new TextDecoder();
  let buf = '';
  let text = '';
  const calls: { id?: string; name: string; args: string }[] = [];
  const handle = (line: string) => {
    if (!line.startsWith('data:')) return;
    const data = line.slice(5).trim();
    if (!data || data === '[DONE]') return;
    let j: { choices?: { delta?: { content?: string | null; tool_calls?: { index: number; id?: string; function?: { name?: string; arguments?: string } }[] } }[]; error?: { message?: string } };
    try { j = JSON.parse(data); } catch { return; }
    if (j.error) throw new Error(`groq stream ${j.error.message ?? 'error'}`);
    const d = j.choices?.[0]?.delta;
    if (d?.content) { text += d.content; onDelta(d.content); }
    for (const tc of d?.tool_calls ?? []) {
      const c = (calls[tc.index] ??= { name: '', args: '' });
      if (tc.id) c.id = tc.id;
      if (tc.function?.name) c.name += tc.function.name;
      if (tc.function?.arguments) c.args += tc.function.arguments;
    }
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) { handle(buf.slice(0, i).trim()); buf = buf.slice(i + 1); }
  }
  if (buf.trim()) handle(buf.trim());
  const parts: Part[] = [];
  if (text) parts.push({ text });
  calls.filter(Boolean).forEach((c, idx) => {
    let args: Record<string, unknown> = {};
    try { args = JSON.parse(c.args || '{}'); } catch { args = {}; }
    parts.push({ functionCall: { name: c.name, args, id: c.id ?? `${c.name}_${idx}` } });
  });
  return { content: { role: 'model', parts }, grounding: { sources: [] } };
}

export async function generate(opts: {
  model?: string;
  system?: string;
  contents: Content[];
  functions?: FunctionDecl[];
  googleSearch?: boolean;
  json?: boolean;
  temperature?: number;
  responseModalities?: string[];
  /** Streams answer text as it is written (Groq). Other providers call it once with the whole text. */
  onDelta?: (text: string) => void;
}): Promise<{ content: Content; grounding: Grounding; blocked?: string }> {
  if (process.env.GROQ_API_KEY && !opts.responseModalities?.includes('IMAGE')) {
    return generateWithGroq(opts);
  }
  if (opts.onDelta) {
    const { onDelta, ...rest } = opts;
    const r = await generate(rest);
    const t = textOf(r.content);
    if (t && !callsOf(r.content).length) onDelta(t);
    return r;
  }
  const tools: Record<string, unknown>[] = [];
  if (opts.functions?.length) tools.push({ functionDeclarations: opts.functions });
  if (opts.googleSearch && process.env.GEMINI_SEARCH !== 'off') tools.push({ googleSearch: {} });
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

/** Speech to text for the mic button (Groq Whisper when GROQ_API_KEY is set, else Gemini) */
export async function transcribe(base64: string, mimeType: string, langHint = 'en'): Promise<string> {
  if (process.env.GROQ_API_KEY) {
    const ext = mimeType.includes('mp4') || mimeType.includes('m4a') ? 'm4a' : mimeType.includes('wav') ? 'wav' : mimeType.includes('ogg') ? 'ogg' : 'webm';
    const form = new FormData();
    form.append('file', new Blob([Buffer.from(base64, 'base64')], { type: mimeType }), `audio.${ext}`);
    form.append('model', 'whisper-large-v3-turbo');
    if (langHint && langHint.length === 2) form.append('language', langHint);
    const res = await fetch(`${GROQ_BASE}/audio/transcriptions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env('GROQ_API_KEY')}` },
      body: form,
    });
    if (!res.ok) throw new Error(`groq whisper ${res.status} ${(await res.text()).slice(0, 200)}`);
    const data = (await res.json()) as { text?: string };
    return (data.text ?? '').trim();
  }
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
