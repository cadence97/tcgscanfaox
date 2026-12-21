import { similarity } from '../scan/parse';
import { getJson, num } from './http';
import type { Candidate, Finish, PlacedLine } from './types';
import { PKMN_NUM } from './detect';

/**
 * Pokémon: text → clues → printings, using TCGdex (free, no key; TCGplayer + Cardmarket
 * prices per variant). pokemontcg.io stops working on 1 March 2027, so it isn't used.
 *
 * What a Pokémon card tells us:
 *  - Top line: stage ("BASIC", "STAGE 1"), the name, "HP 120". Name is what's left.
 *  - Bottom: collector number "136/189". A number above the set total (230/198) is a secret
 *    rare: Special Illustration Rare, Hyper Rare (gold) or Illustration Rare in modern sets.
 *    Trainer Gallery / Galarian Gallery / Shiny Vault use "TG12/TG30", "GG35/GG70", "SV045/SV094".
 *  - A regulation mark (a lone D–J in a box) on 2020+ cards.
 *  - Vintage (1999–2003, Wizards of the Coast): "©1999 Wizards", a "1st Edition" stamp,
 *    shadowless frames (no drop shadow on the art box).
 */
export interface PokemonClues {
  name: string | null;
  number: string | null; // as printed, leading zeros dropped: "136", "TG12"
  total: string | null; // "189", "TG30"
  hp: number | null;
  regulation: string | null;
  year: number | null;
  wotc: boolean;
  firstEdition: boolean;
  /** black star promo code ("SWSH050", "SVP 050", "SM60"): no "123/198" number on these */
  promo?: string | null;
}

const STAGE = /\b(BASIC|STAGE\s?[12]|BREAK|MEGA|VMAX|VSTAR|V-UNION|LEVEL\s?X|TRAINER|SUPPORTER|ITEM|STADIUM|POK[EÉ]MON TOOL|ENERGY|TERA)\b/gi;

export function pokemonName(lines: PlacedLine[]): string | null {
  const top = lines.filter((l) => l.v < 0.16).sort((a, b) => a.v - b.v || a.u - b.u);
  for (const l of top) {
    let t = l.t
      .replace(/[’`´]/g, "'")
      .replace(/Evolves from.*$/i, '')
      .replace(/\b(HP)\s?\d{2,3}\b|\b\d{2,3}\s?HP\b/gi, ' ')
      .replace(STAGE, ' ')
      .replace(/[^A-Za-zÀ-ÿ'.\-♀♂ ]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    // the stage badge sometimes reads as a stray "I"/"l" in front
    t = t.replace(/^(?:[IlO]\s)+/, '').trim();
    if (t.replace(/[^A-Za-z]/g, '').length >= 3) return t;
  }
  return null;
}

export function parsePokemon(lines: PlacedLine[]): PokemonClues {
  const all = lines.map((l) => l.t).join('\n');
  const bottom = lines.filter((l) => l.v > 0.82).map((l) => l.t).join('\n');
  const m = (bottom.match(PKMN_NUM) ?? all.match(PKMN_NUM)) as RegExpMatchArray | null;
  let number: string | null = null;
  let total: string | null = null;
  if (m) {
    number = m[1].toUpperCase().replace(/^([A-Z]*)0+(?=\d)/, '$1');
    total = m[2].toUpperCase().replace(/^([A-Z]*)0+(?=\d)/, '$1');
  }
  const hp = all.match(/\bHP\s?(\d{2,3})\b|\b(\d{2,3})\s?HP\b/);
  const reg = bottom.match(/(?:^|\s)([D-J])(?=\s|$)/m);
  // "©1995, 96, 98, 99 Nintendo … ©1999 Wizards": the latest year is the print's
  const years = [...all.matchAll(/©\s?((?:19|20)\d{2})/g)].map((x) => parseInt(x[1], 10));
  const y = years.length ? [String(Math.max(...years)), String(Math.max(...years))] : null;
  // black star promos print a code instead of number/total
  let promo: string | null = null;
  if (!m) {
    const pm = (bottom || all).toUpperCase().match(/\b(SWSH|SVP|SM|XY|BW|DP|HGSS|NP)\s?(?:EN\s?)?(\d{1,3})\b/);
    if (pm) promo = `${pm[1]}${pm[2]}`;
  }
  return {
    promo,
    name: pokemonName(lines),
    number,
    total,
    hp: hp ? parseInt(hp[1] ?? hp[2], 10) : null,
    regulation: reg ? reg[1] : null,
    year: y ? parseInt(y[1], 10) : null,
    wotc: /Wizards/i.test(all),
    firstEdition: /1st\s?Ed|EDITION\s?1|Edition/i.test(all),
  };
}

/** Is this collector number past the set's printed total? (secret / SIR / gold) */
export function isSecret(number: string | null, total: string | null): boolean {
  if (!number || !total) return false;
  const a = parseInt(number.replace(/\D/g, ''), 10);
  const b = parseInt(total.replace(/\D/g, ''), 10);
  return !!a && !!b && a > b && number.replace(/\d/g, '') === total.replace(/\d/g, '');
}

const API = 'https://api.tcgdex.net/v2/en';

/** TCGdex pricing → USD per finish. Keys vary a little between sets, so match loosely. */
export function tcgdexPrices(pricing: any): { usd: Partial<Record<Finish, number | null>>; eur: Partial<Record<Finish, number | null>>; firstEd: number | null } {
  const usd: Partial<Record<Finish, number | null>> = {};
  const eur: Partial<Record<Finish, number | null>> = {};
  let firstEd: number | null = null;
  const tp = pricing?.tcgplayer ?? {};
  for (const [k, v] of Object.entries<any>(tp)) {
    if (!v || typeof v !== 'object') continue;
    const p = num(v.marketPrice) ?? num(v.midPrice) ?? num(v.lowPrice);
    const key = k.toLowerCase();
    if (key.includes('1st')) firstEd = Math.max(firstEd ?? 0, p ?? 0) || firstEd;
    else if (key.includes('reverse')) usd.reverse = p;
    else if (key.includes('holo')) usd.holo = p;
    else if (key.includes('normal') || key.includes('unlimited')) usd.normal = p;
  }
  const cm = pricing?.cardmarket;
  if (cm) {
    eur.normal = num(cm.trend) ?? num(cm.avg);
    eur.holo = num(cm['trend-holo']) ?? num(cm['avg-holo']);
    eur.reverse = eur.holo; // Cardmarket lumps reverse holo in with holo
  }
  return { usd, eur, firstEd };
}

export function tcgdexToCandidate(c: any): Candidate {
  const v = c.variants ?? {};
  const finishes: Finish[] = [];
  if (v.normal) finishes.push('normal');
  if (v.holo) finishes.push('holo');
  if (v.reverse) finishes.push('reverse');
  if (!finishes.length) finishes.push('normal');
  const { usd, eur, firstEd } = tcgdexPrices(c.pricing);
  const official = c.set?.cardCount?.official;
  const secret = official && isSecret(String(c.localId), String(official));
  const rarity = String(c.rarity ?? '');
  const variant =
    /special illustration/i.test(rarity) ? 'Special Illustration Rare'
    : /illustration rare/i.test(rarity) ? 'Illustration Rare'
    : /hyper|gold/i.test(rarity) ? 'Hyper Rare (gold)'
    : /secret/i.test(rarity) || secret ? 'Secret Rare'
    : /full art|ultra/i.test(rarity) ? 'Ultra Rare'
    : undefined;
  const year = parseInt(String(c.set?.releaseDate ?? c.updated ?? '').slice(0, 4), 10) || undefined;
  return {
    id: c.id,
    name: c.name,
    setCode: String(c.set?.id ?? '').toUpperCase(),
    setName: c.set?.name ?? '',
    number: String(c.localId ?? ''),
    rarity,
    variant,
    image: c.image ? `${c.image}/low.png` : undefined,
    imageLarge: c.image ? `${c.image}/high.png` : undefined,
    finishes,
    usd,
    eur,
    artist: c.illustrator,
    year,
    typeLine: [c.category, c.stage, (c.types ?? []).join('/')].filter(Boolean).join(' · '),
    text: (c.attacks ?? []).map((a: any) => `${a.name}${a.damage ? ` ${a.damage}` : ''}`).join(' / '),
    era: v.firstEdition ? (firstEd ? `1st Edition available ($${firstEd.toFixed(2)})` : '1st Edition available') : undefined,
  };
}

const pad3 = (n: string) => n.replace(/^([A-Z]*)(\d+)$/, (_, p, d) => p + d.padStart(3, '0'));

/**
 * Printings that fit the clues. Collector number first (TCGdex can filter by it),
 * then the name and the set total narrow it down. Returns best first.
 */
export async function pokemonCandidates(cl: PokemonClues): Promise<Candidate[]> {
  const briefs: any[] = [];
  const seen = new Set<string>();
  const add = (list: any) => (Array.isArray(list) ? list : []).forEach((b: any) => !seen.has(b.id) && (seen.add(b.id), briefs.push(b)));
  if (cl.number) {
    for (const id of new Set([cl.number, pad3(cl.number)])) {
      const q = cl.name ? `&name=like:${encodeURIComponent(cl.name.split(' ')[0])}` : '';
      add(await getJson(`${API}/cards?localId=eq:${encodeURIComponent(id)}${q}`).catch(() => []));
    }
  }
  // black star promos: TCGdex ids look like "swshp-SWSH050", "svp-050", "smp-SM60"
  if (cl.promo) {
    const [, pre, num] = cl.promo.match(/^([A-Z]+)(\d+)$/) ?? [];
    const bare = String(parseInt(num, 10));
    for (const id of new Set([cl.promo, `${pre}${num.padStart(3, '0')}`, num.padStart(3, '0'), `${pre}${bare.padStart(2, '0')}`, `${pre}${bare}`])) {
      add(await getJson(`${API}/cards?localId=eq:${encodeURIComponent(id)}`).catch(() => []));
    }
  }
  if (!briefs.length && cl.name) add(await getJson(`${API}/cards?name=eq:${encodeURIComponent(cl.name)}`).catch(() => []));
  if (!briefs.length && cl.name) add(await getJson(`${API}/cards?name=like:${encodeURIComponent(cl.name)}`).catch(() => []));

  // closest names first; fetch full details for the best few
  const ranked = briefs
    .map((b) => ({ b, s: cl.name ? similarity(cl.name, b.name ?? '') : 0.5 }))
    .filter((x) => !cl.name || x.s >= 0.55)
    .sort((a, b) => b.s - a.s)
    .slice(0, 12);
  const full = (await Promise.all(ranked.map((x) => getJson(`${API}/cards/${encodeURIComponent(x.b.id)}`).catch(() => null)))).filter(Boolean);

  const score = (c: any) => {
    let s = cl.name ? similarity(cl.name, c.name ?? '') * 4 : 0;
    const off = c.set?.cardCount?.official;
    if (cl.total && off != null && String(off) === cl.total.replace(/^[A-Z]+/, '')) s += 4;
    if (cl.number && String(c.localId).toUpperCase().replace(/^([A-Z]*)0+(?=\d)/, '$1') === cl.number) s += 3;
    if (cl.hp && c.hp && +c.hp === cl.hp) s += 1.5;
    if (cl.regulation && c.regulationMark === cl.regulation) s += 1;
    const y = parseInt(String(c.set?.releaseDate ?? '').slice(0, 4), 10);
    if (cl.year && y && Math.abs(y - cl.year) <= 1) s += 1;
    if (cl.wotc && y && y > 2003) s -= 2;
    // a promo code read: promo sets win; none read: regular sets are likelier
    const promoSet = /p$/.test(String(c.set?.id ?? '')) || /promo/i.test(String(c.set?.name ?? ''));
    if (cl.promo) s += promoSet ? 5 : -3;
    else if (promoSet) s -= 1;
    return s;
  };
  return full
    .map((c) => ({ c, s: score(c) }))
    .sort((a, b) => b.s - a.s)
    .map((x) => tcgdexToCandidate(x.c));
}
