import { useStore } from '../store';
import { ChatMsg, ScannedCard } from '../types';
import { cardByName, legalities, rulings } from './scryfall';
import { money } from '../theme';
import { activeSource, SOURCE } from './priceSources';

/**
 * Chat brain, cheapest-first:
 *  1. Local answers about YOUR data (collection value, top cards) — free, instant.
 *  2. Scryfall lookups for [[Card Name]] — free, real data (price, oracle text, legality, rulings).
 *  3. An LLM for real conversation, either:
 *     a) your Cloudflare Worker (server/worker.js) — key stays on the server. Use this to ship.
 *     b) a Gemini key pasted in Sanctum — quick testing only, the key lives on this phone.
 */
export const GEMINI_MODEL = 'gemini-3.5-flash-lite';

const SYSTEM = `You are the assistant inside TCGScanFaox, a card scanner for Magic: The Gathering, Pokémon, One Piece and Riftbound, used by the FaoxTCG shop in New Zealand.
Talk like a friendly, slightly dry local game store regular, not a corporate assistant.
Keep answers under 120 words. Use plain sentences, no markdown headings.
When CARD FACTS are given, they are the truth for oracle text, legality and price. Never invent prices.
Use the collection summary for personal questions (what to build, what to sell, what's worth sleeving).`;

async function callGemini(key: string, history: ChatMsg[], text: string, context: string) {
  const contents = [...history.slice(-8), { role: 'user', text } as ChatMsg].map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.text }],
  }));
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM + '\n\n' + context }] },
      contents,
      generationConfig: { maxOutputTokens: 400, temperature: 0.5 },
    }),
  });
  const j = await res.json();
  if (!res.ok) throw new Error(j?.error?.message ?? String(res.status));
  return (j.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text).join('') || '…';
}
export async function ask(text: string, history: ChatMsg[]): Promise<{ text: string; card?: ScannedCard }> {
  const st = useStore.getState();
  const names = [...text.matchAll(/\[\[([^\]]+)\]\]/g)].map((m) => m[1].trim()).slice(0, 3);

  // 1) local questions about the user's stuff
  const local = localAnswer(text);
  if (local && !names.length) return { text: local };

  // 2) card facts
  const facts: string[] = [];
  let firstCard: ScannedCard | undefined;
  for (const n of names) {
    try {
      const c = await cardByName(n);
      firstCard ??= c;
      const [legal, rules] = await Promise.all([legalities(c.name), rulings(c.id)]);
      const legalIn = legal ? Object.entries(legal).filter(([, v]) => v === 'legal').map(([k]) => k) : [];
      facts.push(
        [
          `${c.name} ${c.manaCost} — ${c.typeLine}`,
          c.oracleText,
          `Set: ${c.setName} (${c.setCode}) · ${c.rarity}`,
          `Price: ${money(c.priceNonfoil)} non-foil / ${money(c.priceFoil)} foil (${c.priceFrom ? SOURCE[c.priceFrom].name : activeSource()})`,
          legalIn.length ? `Legal in: ${legalIn.slice(0, 8).join(', ')}` : '',
          rules.length ? `Rulings:\n- ${rules.join('\n- ')}` : '',
        ]
          .filter(Boolean)
          .join('\n')
      );
    } catch {
      facts.push(`Couldn't find a card called "${n}".`);
    }
  }

  // 3) LLM if configured
  const endpoint = st.settings.aiEndpoint.trim();
  const key = st.settings.geminiKey.trim();
  if (!endpoint && key) {
    try {
      const ctx = `CARD FACTS:\n${facts.join('\n\n') || '(none)'}\n\nUSER COLLECTION:\n${JSON.stringify(collectionSummary())}`;
      return { text: await callGemini(key, history, text, ctx), card: firstCard };
    } catch (e: any) {
      const why = String(e?.message ?? e);
      if (facts.length) return { text: facts.join('\n\n') + `\n\n(The AI is unavailable: ${why})`, card: firstCard };
      return { text: `Couldn't reach Gemini: ${why}. Check your key in Profile.` };
    }
  }
  if (endpoint) {
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [...history.slice(-8), { role: 'user', text }].map((m) => ({ role: m.role, text: m.text })),
          facts: facts.join('\n\n'),
          collection: collectionSummary(),
        }),
      });
      if (!res.ok) throw new Error(String(res.status));
      const j = await res.json();
      return { text: j.reply ?? '…', card: firstCard };
    } catch (e) {
      if (facts.length) return { text: facts.join('\n\n') + `\n\n(AI server unreachable — showing card data only.)`, card: firstCard };
      return { text: `Couldn't reach your AI server (${String(e)}). Check the URL in Profile.` };
    }
  }

  if (facts.length) return { text: facts.join('\n\n'), card: firstCard };
  if (local) return { text: local };
  return {
    text:
      "No AI hooked up yet, so I'm running on card data alone. I can still look up any card if you wrap it in double brackets, like [[Sol Ring]], and tell you what your collection is worth.\n\n" +
      'For rules questions and deck advice, paste a free Gemini key (or your Worker URL) in Profile.',
  };
}

function collectionSummary() {
  const { collections } = useStore.getState();
  const all = collections.flatMap((c) => c.cards);
  const top = [...all].sort((a, b) => (b.priceUsd ?? 0) - (a.priceUsd ?? 0)).slice(0, 10);
  return {
    collections: collections.map((c) => ({ name: c.name, cards: c.cards.length })),
    totalCards: all.length,
    totalValue: +all.reduce((s, c) => s + (c.priceUsd ?? 0), 0).toFixed(2),
    top: top.map((c) => `${c.name} (${c.setCode}${c.foil ? ', foil' : ''}) ${money(c.priceUsd)}`),
  };
}

function localAnswer(q: string): string | null {
  const t = q.toLowerCase();
  const s = collectionSummary();
  if (/(most valuable|best card|top cards|highest)/.test(t)) {
    if (!s.top.length) return "Your collection's empty so far. Scan a few cards and file them, then ask me again.";
    return `Here's what you've got at the top:\n${s.top.slice(0, 5).map((x, i) => `${i + 1}. ${x}`).join('\n')}`;
  }
  if (/(collection|total).*(worth|value)|how much.*(worth|collection)/.test(t)) {
    return `You have ${s.totalCards} cards across ${s.collections.length} collection${s.collections.length === 1 ? '' : 's'}, worth about ${money(s.totalValue)} at today's prices.`;
  }
  return null;
}
