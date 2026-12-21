import type { ScannedCard } from '../types';
import { uid } from '../services/scryfall';
import { artDistance } from '../../modules/scan-vision';
import { feedFor } from '../services/tcgFeed';
import type { Candidate, Finish, Game, PlacedLine } from './types';
import { isShiny } from './types';
import { priceFor } from './price';
import { parsePokemon, pokemonCandidates, isSecret } from './pokemon';
import { onePieceCandidates, parseOnePiece } from './onepiece';
import { parseRiftbound, riftboundCandidates } from './riftbound';

/**
 * Pokémon, One Piece and Riftbound: text → candidates → the exact printing.
 *
 *   1. Each game's reader turns the text into clues (code / number / name) and asks its
 *      database for every printing that fits.
 *   2. If more than one printing fits (alt arts, parallels, manga, SP, SIR, signatures),
 *      the camera's whole-card fingerprint is compared with each printing's image and the
 *      closest picture wins. If no picture is clearly closer, the cheapest fitting printing
 *      is used and the card is flagged `needsCheck`, so it's never over-valued by accident.
 *   3. The finish starts as the printing's only finish, or the plainest one; the foil
 *      detector (src/scan/foil.ts) upgrades it while the card stays in view.
 */
export interface OtherMatch {
  card: ScannedCard;
  confidence: 'exact' | 'name';
  key: string;
  candidates: Candidate[];
}

/** swappable for tests */
let artDist: (sig: number[], urls: string[]) => Promise<number[]> = artDistance;
export const __setWholeDistance = (f: typeof artDist) => (artDist = f);

export async function candidatesFor(game: Exclude<Game, 'mtg'>, lines: PlacedLine[]): Promise<{ list: Candidate[]; exactCode: boolean; hint?: string }> {
  if (game === 'pokemon') {
    const cl = parsePokemon(lines);
    const list = await pokemonCandidates(cl);
    const hint = cl.firstEdition && cl.wotc ? '1st Edition?' : isSecret(cl.number, cl.total) ? 'Secret rare' : undefined;
    return { list, exactCode: !!(cl.number && cl.total), hint };
  }
  if (game === 'onepiece') {
    const cl = parseOnePiece(lines);
    return { list: await onePieceCandidates(cl), exactCode: !!cl.code };
  }
  const cl = parseRiftbound(lines);
  return { list: await riftboundCandidates(cl), exactCode: !!(cl.set && cl.number) };
}

/** Pick the printing by picture. Returns the index into `list`, and whether it's clear. */
export async function pickByPicture(list: Candidate[], whole: number[] | null | undefined): Promise<{ index: number; clear: boolean }> {
  if (list.length <= 1) return { index: 0, clear: true };
  // printings that share one picture (reprints) don't need telling apart by art
  const urls = [...new Set(list.map((c) => c.image).filter(Boolean))] as string[];
  if (urls.length <= 1 || !whole?.length) return { index: 0, clear: urls.length <= 1 };
  const d = await artDist(whole, urls);
  let bi = -1;
  for (let i = 0; i < d.length; i++) if (d[i] < 9 && (bi < 0 || d[i] < d[bi])) bi = i;
  if (bi < 0) return { index: 0, clear: false };
  const sorted = [...d].filter((x) => x < 9).sort((a, b) => a - b);
  const gap = (sorted[1] ?? 9) - sorted[0];
  const index = list.findIndex((c) => c.image === urls[bi]);
  return { index: Math.max(0, index), clear: d[bi] < 0.6 && gap >= 0.08 };
}

export function plainest(finishes: Finish[]): Finish {
  for (const f of ['normal', 'holo', 'foil', 'reverse', 'etched'] as Finish[]) if (finishes.includes(f)) return f;
  return finishes[0] ?? 'normal';
}

export { priceFor };

/** The game's own rarity, squeezed into Magic's four tiers (for colours and filters). */
export function toRarity(r: string): ScannedCard['rarity'] {
  const t = r.toLowerCase();
  if (/^(sec|sp|tr)$|secret|special|hyper|illustration|showcase|signature|gold|mythic|overnumbered/.test(t)) return 'mythic';
  if (/^(sr|l|r)$|rare|epic|ultra|holo|double/.test(t)) return 'rare';
  if (/^uc$|uncommon/.test(t)) return 'uncommon';
  if (/promo|^p$/.test(t)) return 'special';
  return 'common';
}

export function candidateToCard(game: Game, c: Candidate, finish?: Finish): ScannedCard {
  const f = finish ?? plainest(c.finishes);
  const usd = { ...c.usd };
  const price = priceFor(usd, f);
  const shinyAlt = c.finishes.find(isShiny);
  return {
    uid: uid(),
    id: `${game}:${c.id}`,
    game,
    name: c.name,
    setCode: c.setCode,
    setName: c.setName,
    collectorNumber: c.number,
    rarity: toRarity(c.rarity),
    rarityText: c.rarity,
    foil: isShiny(f),
    finish: f,
    finishes: c.finishes,
    finishPrices: usd,
    variant: c.variant,
    era: c.era,
    tcgplayerId: c.tcgplayerId,
    priceNonfoil: priceFor(usd, plainest(c.finishes)),
    priceFoil: shinyAlt ? priceFor(usd, shinyAlt) : null,
    priceUsd: price,
    priceFrom: 'tcg',
    prices: { tcg: [priceFor(usd, plainest(c.finishes)), shinyAlt ? priceFor(usd, shinyAlt) : null] },
    image: c.image,
    imageSmall: c.image,
    imageLarge: c.imageLarge ?? c.image,
    artist: c.artist,
    typeLine: c.typeLine ?? '',
    manaCost: '',
    cmc: 0,
    colors: [],
    oracleText: c.text,
    scannedAt: Date.now(),
    lang: 'en',
    year: c.year,
  };
}

/** Fill in prices from the TCGCSV feed where the database had none (Riftbound, older prints). */
async function topUp(game: Game, c: Candidate): Promise<Candidate> {
  if (!c.tcgplayerId || Object.values(c.usd).some((v) => v != null)) return c;
  const p = await feedFor(c.tcgplayerId).catch(() => null);
  if (!p) return c;
  const usd: Partial<Record<Finish, number | null>> = { ...c.usd };
  if (p.normal != null) usd.normal = p.normal;
  if (p.foil != null) usd[game === 'pokemon' ? 'holo' : 'foil'] = p.foil;
  if (p.holo != null) usd.holo = p.holo;
  if (p.reverse != null) usd.reverse = p.reverse;
  const finishes = c.finishes.filter((f) => usd[f] != null);
  return { ...c, usd, finishes: finishes.length ? finishes : c.finishes };
}

export async function identifyOther(game: Exclude<Game, 'mtg'>, lines: PlacedLine[], whole: number[] | null | undefined): Promise<OtherMatch | null> {
  const { list, exactCode } = await candidatesFor(game, lines);
  if (!list.length) return null;
  const { index, clear } = await pickByPicture(list, whole);
  const best = await topUp(game, list[index]);
  const card = candidateToCard(game, best);
  const variants = new Set(list.map((c) => c.image)).size;
  if (variants > 1 && !clear) card.needsCheck = true;
  return { card, confidence: exactCode && (variants <= 1 || clear) ? 'exact' : 'name', key: card.id, candidates: list };
}

/** Swap a card to another printing (the variant picker), keeping the copy's own details. */
export async function switchPrinting(game: Game, old: ScannedCard, c: Candidate): Promise<ScannedCard> {
  const full = await topUp(game, c);
  const next = candidateToCard(game, full, old.finish && full.finishes.includes(old.finish) ? old.finish : undefined);
  return { ...next, uid: old.uid, scannedAt: old.scannedAt, condition: old.condition, single: old.single, needsCheck: false };
}

/** Every printing of this card's code/number, as cards, for the "Fix this scan" picker. */
export async function printingsFor(card: ScannedCard): Promise<ScannedCard[]> {
  const g = card.game;
  if (!g || g === 'mtg') return [];
  let list: Candidate[] = [];
  if (g === 'onepiece') list = await onePieceCandidates({ code: card.collectorNumber, rarity: null, name: card.name });
  else if (g === 'riftbound') list = await riftboundCandidates({ set: card.setCode, number: card.collectorNumber, total: null, name: card.name });
  else list = await pokemonCandidates({ name: card.name, number: card.collectorNumber.toUpperCase().replace(/^([A-Z]*)0+(?=\d)/, '$1'), total: null, hp: null, regulation: null, year: null, wotc: false, firstEdition: false, promo: null });
  const out: ScannedCard[] = [];
  for (const c of list.slice(0, 24)) out.push(await switchPrinting(g, card, c));
  return out;
}

/** Search other games by name, for "Wrong card? Search the right one". */
export async function searchOther(game: Exclude<Game, 'mtg'>, q: string): Promise<ScannedCard[]> {
  if (q.trim().length < 2) return [];
  let list: Candidate[] = [];
  if (game === 'pokemon') list = await pokemonCandidates({ name: q.trim(), number: null, total: null, hp: null, regulation: null, year: null, wotc: false, firstEdition: false });
  else if (game === 'riftbound') list = await riftboundCandidates({ set: null, number: null, total: null, name: q.trim() });
  else if (/^(OP|ST|EB|PRB)\d{2}-\d{3}$|^P-\d{3}$/i.test(q.trim())) list = await onePieceCandidates({ code: q.trim().toUpperCase(), rarity: null, name: null });
  return list.slice(0, 24).map((c) => candidateToCard(game, c));
}
