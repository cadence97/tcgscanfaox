/**
 * TCGScanFaox AI proxy — Cloudflare Worker (free plan).
 * Keeps your LLM API key OFF the phone. The app POSTs:
 *   { messages: [{role, text}], facts: "Scryfall card data", collection: {...} }
 * and gets back { reply }.
 *
 * Deploy:
 *   npm i -g wrangler && wrangler login
 *   wrangler deploy server/worker.js --name mtg-ai --compatibility-date 2026-12-01
 *   wrangler secret put GEMINI_API_KEY      (free key from aistudio.google.com)
 *   # optional: wrangler secret put PROVIDER  -> "gemini" (default) | "openai" (Groq/OpenRouter)
 *   # optional: OPENAI_BASE_URL, OPENAI_API_KEY, MODEL
 * Then paste https://mtg-ai.<you>.workers.dev into the app: Profile → AI assistant.
 */

const SYSTEM = `You are TCGScanFaox's Magic: The Gathering assistant.
- Answer rules, card, deck-building and pricing questions briefly (under 150 words).
- When CARD FACTS are provided, treat them as the source of truth for text, legality and price.
- Never invent prices; if none are provided, say you don't have a price.
- Use the user's collection summary for personal questions (what to build, what to sell).`;

// Simple per-IP rate limit (in-memory per isolate; good enough to stop abuse on free tier)
const hits = new Map();

export default {
  async fetch(req, env) {
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    };
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (req.method !== 'POST') return new Response('POST only', { status: 405, headers: cors });

    const ip = req.headers.get('CF-Connecting-IP') || 'x';
    const now = Date.now();
    const h = (hits.get(ip) || []).filter((t) => now - t < 60_000);
    if (h.length >= 12) return json({ reply: 'Slow down a little — try again in a minute.' }, cors, 429);
    hits.set(ip, [...h, now]);

    let body;
    try {
      body = await req.json();
    } catch {
      return json({ reply: 'Bad request' }, cors, 400);
    }
    const messages = (body.messages || []).slice(-8).map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', text: String(m.text).slice(0, 2000) }));
    const context = `CARD FACTS:\n${body.facts || '(none)'}\n\nUSER COLLECTION:\n${JSON.stringify(body.collection || {}).slice(0, 3000)}`;

    try {
      const reply = (env.PROVIDER || 'gemini') === 'openai' ? await openai(env, messages, context) : await gemini(env, messages, context);
      return json({ reply }, cors);
    } catch (e) {
      return json({ reply: `AI error: ${e.message}` }, cors, 502);
    }
  },
};

async function gemini(env, messages, context) {
  // Stable Flash-Lite as of Dec 2026. Swap via the MODEL secret if Google retires it.
  const model = env.MODEL || 'gemini-3.5-flash-lite';
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM + '\n\n' + context }] },
      contents: messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.text }] })),
      generationConfig: { maxOutputTokens: 400, temperature: 0.4 },
    }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error?.message || r.status);
  return j.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '…';
}

// Any OpenAI-compatible API: Groq (https://api.groq.com/openai/v1), OpenRouter (https://openrouter.ai/api/v1)
async function openai(env, messages, context) {
  const r = await fetch(`${env.OPENAI_BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.OPENAI_API_KEY}` },
    body: JSON.stringify({
      model: env.MODEL,
      max_tokens: 400,
      temperature: 0.4,
      messages: [{ role: 'system', content: SYSTEM + '\n\n' + context }, ...messages.map((m) => ({ role: m.role, content: m.text }))],
    }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error?.message || r.status);
  return j.choices?.[0]?.message?.content || '…';
}

function json(obj, headers, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { ...headers, 'Content-Type': 'application/json' } });
}
