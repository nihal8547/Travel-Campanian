// Check that the AI provider works from this server: `npm run llm-test`
// (on the VPS: docker compose exec api npm run llm-test). Prints which provider answered, a reply, and a tool call.
import { callsOf, generate, textOf } from '../providers/gemini.ts';

const provider = process.env.GROQ_API_KEY ? `Groq (${process.env.GROQ_MODEL || 'openai/gpt-oss-120b'})` : process.env.GEMINI_API_KEY ? `Gemini (${process.env.GEMINI_MODEL || 'gemini-3.5-flash'})` : 'none';
console.log(`Provider: ${provider}`);
if (provider === 'none') { console.error('No GROQ_API_KEY or GEMINI_API_KEY in .env'); process.exit(1); }

let ok = true;
const t0 = Date.now();
try {
  const r = await generate({ system: 'You are Wayla, a friendly Qatar travel assistant. Answer in one short sentence.', contents: [{ role: 'user', parts: [{ text: 'Say hello and tell me one place to visit in Doha.' }] }] });
  console.log(`1. Chat OK (${Date.now() - t0} ms): ${textOf(r.content).slice(0, 200)}`);
} catch (e) { ok = false; console.error(`1. Chat FAILED: ${String(e).slice(0, 300)}`); }

const t1 = Date.now();
try {
  const r = await generate({
    system: 'Use the tool to answer.',
    contents: [{ role: 'user', parts: [{ text: 'What is the weather at the Corniche (lat 25.30, lng 51.53) right now?' }] }],
    functions: [{ name: 'get_weather', description: 'Weather forecast for a place', parameters: { type: 'object', properties: { lat: { type: 'number' }, lng: { type: 'number' } }, required: ['lat', 'lng'] } }],
  });
  const calls = callsOf(r.content);
  if (calls.length) console.log(`2. Tool call OK (${Date.now() - t1} ms): ${calls[0].name}(${JSON.stringify(calls[0].args)})`);
  else { ok = false; console.error(`2. Tool call MISSING. Model said: ${textOf(r.content).slice(0, 200)}`); }
} catch (e) { ok = false; console.error(`2. Tool call FAILED: ${String(e).slice(0, 300)}`); }

if (process.env.TAVILY_API_KEY) {
  const { tavilySearch } = await import('../providers/websearch.ts');
  try { const r = await tavilySearch('events in Doha this week', { max: 3 }); console.log(`3. Web search (Tavily) OK: ${r.length} results, e.g. ${r[0]?.url ?? '-'}`); }
  catch (e) { ok = false; console.error(`3. Web search (Tavily) FAILED: ${String(e).slice(0, 200)}`); }
} else console.log('3. Web search: no TAVILY_API_KEY, Auto-discover is off');

console.log(ok ? '✅ AI provider is working' : '❌ AI provider has a problem (see above)');
process.exit(ok ? 0 : 1);
