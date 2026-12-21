import type { ScannedCard } from '../types';
import type { Clues } from '../scan/parse';
import { nameMatch } from '../scan/parse';
import type { Border } from '../scan/match';
import { mapCard, scryGet } from '../services/scryfall';
import { getJson } from '../games/http';
import { tcgdexToCandidate } from '../games/pokemon';
import { onePieceCandidates } from '../games/onepiece';
import { riftcodexToCandidate } from '../games/riftbound';
import { candidateToCard } from '../games/identify';
import type { Game, PlacedLine } from '../games/types';
import { idFor } from './pictureDb';
import { mtgPromoScore } from '../scan/details';

/**
 * Picture-first recognition (how ManaBox, Grimoria, CollX and Collectr work):
 *
 *   1. The camera look already carries the closest fingerprints from the picture database
 *      (matched natively, a few ms for every card of all four games).
 *   2. Everything within LOOKALIKE of the best match is a look-alike group: the same
 *      picture printed more than once (reprints, ★ foil printings, FNM / prerelease promos
 *      with the original art, One Piece parallels with the base art).
 *   3. Inside the group, the printed text decides: set code, collector number, ★, set size,
 *      © year, border colour, the name/flavor name. If it still can't, the cheapest is used
 *      and the card is flagged `needsCheck` so the "Fix this scan" picker shows the group.
 *
 * Tested on all 4,534 One Piece images with simulated phone photos (tools/bench-cardhash.ts):
 * the right card 100% of the time; the exact printing first ~92%, the rest being printings
 * whose pictures are identical, which step 3 handles.
 */
export interface PictureHit {
  g: string;
  i: number;
  d: number;
}

/** Below this the picture is a confident match; same-card distances run 0.10–0.25, others 0.33+. */
export const SURE = 0.27;
export const MAYBE = 0.31;
/** printings closer than this to the best are treated as the same picture */
export const LOOKALIKE = 0.035;

export interface PictureMatch {
  game: Game;
  card: ScannedCard;
  confidence: 'exact' | 'name';
  key: string;
  /** the look-alike group, as cards, for the picker */
  group: ScannedCard[];
  distance: number;
}

/** Is the picture match good enough to use at all, and is it ambiguous between games? */
export function pictureVerdict(hits: PictureHit[] | null | undefined): { use: boolean; sure: boolean; group: PictureHit[] } {
  if (!hits?.length) return { use: false, sure: false, group: [] };
  const best = hits[0];
  // look-alike groups only exist around a confident match; a weak best match must stand
  // clear of everything else, or the picture isn't telling us anything
  const confident = best.d <= SURE;
  const group = confident ? hits.filter((h) => h.g === best.g && h.d <= best.d + LOOKALIKE) : [best];
  const rival = confident ? hits.find((h) => h.d > best.d + LOOKALIKE) : hits[1];
  const gap = rival ? rival.d - best.d : 1;
  return { use: best.d <= MAYBE && gap >= 0.04, sure: best.d <= SURE && gap >= 0.06, group };
}

// ------------------------------------------------------------------ id → card, per game
const scryCache = new Map<string, any>();
async function scryfallCards(ids: string[]): Promise<any[]> {
  const want = [...new Set(ids.map((x) => x.split('#')[0]))].filter((x) => !scryCache.has(x));
  if (want.length) {
    const r = await scryGet('/cards/collection', { identifiers: want.slice(0, 75).map((id) => ({ id })) });
    for (const c of r.data ?? []) scryCache.set(c.id, c);
  }
  return ids.map((x) => scryCache.get(x.split('#')[0])).filter(Boolean);
}

/** Score a Magic printing inside a look-alike group by what the text says. */
export function clueScore(c: any, clues: Clues | null, border: Border): number {
  if (!clues) return mtgPromoScore(c, []) - (c.oversized || c.digital ? 3 : 0);
  let s = 0;
  const num = String(c.collector_number ?? '');
  if (clues.set && String(c.set).toUpperCase() === clues.set) s += 6;
  if (clues.number && num.replace('★', '') === clues.number) s += 4;
  if (clues.star && num.endsWith('★')) s += 4;
  if (!clues.star && num.endsWith('★')) s -= 2;
  if (clues.year) {
    // the © year is the print year on old frames: exact is strong, a year off is weak
    const y = parseInt(String(c.released_at).slice(0, 4), 10);
    if (y === clues.year) s += 3;
    else if (y && Math.abs(y - clues.year) <= 1) s += 1;
  }
  if (border && c.border_color === border) s += 1;
  if (clues.title) {
    const names = [c.name, c.flavor_name, c.printed_name, ...(c.card_faces ?? []).flatMap((f: any) => [f.name, f.flavor_name])].filter(Boolean);
    const best = Math.max(0, ...names.map((n: string) => nameMatch(clues.title!, n)));
    if (best < 0.45) s -= 4; // the text contradicts the picture
    if (c.flavor_name && nameMatch(clues.title, c.flavor_name) > 0.8) s += 3;
  }
  // promos with the regular art: the marks decide (FNM / DCI / MAGIC watermark, stamps)
  s += mtgPromoScore(c, clues.marks ?? []);
  if (c.oversized || c.digital) s -= 3;
  return s;
}

async function cardsFor(game: Game, ids: string[]): Promise<{ id: string; card: ScannedCard; raw: any }[]> {
  if (game === 'mtg') {
    const raws = await scryfallCards(ids);
    return raws.map((raw) => ({ id: raw.id, card: mapCard(raw, !(raw.finishes ?? ['nonfoil']).includes('nonfoil')), raw }));
  }
  if (game === 'pokemon') {
    const out = await Promise.all(ids.map((id) => getJson(`https://api.tcgdex.net/v2/en/cards/${encodeURIComponent(id)}`).catch(() => null)));
    return out.filter(Boolean).map((raw: any) => ({ id: raw.id, card: candidateToCard('pokemon', tcgdexToCandidate(raw)), raw }));
  }
  if (game === 'riftbound') {
    const out = await Promise.all(ids.map((id) => getJson(`https://api.riftcodex.com/cards/${encodeURIComponent(id)}`).catch(() => null)));
    return out.filter(Boolean).map((raw: any) => ({ id: raw.id, card: candidateToCard('riftbound', riftcodexToCandidate(raw)), raw }));
  }
  // One Piece ids are image ids ("OP05-119_p2"): look the code up once, pick the images
  const codes = [...new Set(ids.map((x) => x.split('_')[0]))];
  const all = (await Promise.all(codes.map((code) => onePieceCandidates({ code, rarity: null, name: null }).catch(() => [])))).flat();
  return ids
    .map((id) => all.find((c) => c.id === id))
    .filter(Boolean)
    .map((c: any) => ({ id: c.id, card: candidateToCard('onepiece', c), raw: c }));
}

export async function identifyByPicture(hits: PictureHit[], clues: Clues | null, lines: PlacedLine[], border: Border): Promise<PictureMatch | null> {
  const v = pictureVerdict(hits);
  if (!v.use) return null;
  const game = v.group[0].g as Game;
  const ids = v.group.map((h) => idFor(h.g, h.i)).filter(Boolean) as string[];
  if (!ids.length) return null;
  const cards = await cardsFor(game, ids.slice(0, 16)).catch(() => []);
  if (!cards.length) return null;

  // order by the picture first, then let the text decide inside the group
  const pos = (id: string) => ids.findIndex((x) => x.split('#')[0] === id);
  const text = lines.map((l) => l.t).join(' ').toUpperCase();
  const scored = cards
    .map((x) => {
      let s = -pos(x.id) * 0.01;
      if (game === 'mtg') s += clueScore(x.raw, clues, border);
      else if (x.card.collectorNumber && text.includes(x.card.collectorNumber.toUpperCase())) s += 2;
      return { ...x, s };
    })
    .sort((a, b) => b.s - a.s);
  const top = scored[0];
  const second = scored[1];
  // a so-so picture that the printed name clearly contradicts: let the text pipeline decide
  if (!v.sure && game === 'mtg' && clues?.title && clues.title.length >= 5 && top.s <= -3) return null;
  // a clear winner: only one printing in the group, or the text singles one out
  const decided = !second || top.s - second.s >= 1.5;
  const card: ScannedCard = { ...top.card };
  if (!decided) {
    // never over-value: take the cheapest of the tied printings, and ask
    const tied = scored.filter((x) => top.s - x.s < 1.5);
    const cheapest = tied.reduce((a, b) => ((a.card.priceUsd ?? 1e9) <= (b.card.priceUsd ?? 1e9) ? a : b));
    Object.assign(card, cheapest.card, { uid: card.uid });
    card.needsCheck = true;
  }
  const sure = v.sure && decided;
  return { game, card, confidence: sure ? 'exact' : 'name', key: card.id, group: scored.map((x) => x.card), distance: hits[0].d };
}
