import { Platform } from 'react-native';
import { ScannedCard, Rarity, SetInfo } from '../types';
import { activeSource, pick, PriceMap } from './priceSources';

/**
 * Scryfall is free (no key). Their guidelines ask for:
 *  - 50–100 ms between requests (we're far slower than that)
 *  - a descriptive User-Agent + Accept header
 *  - caching data instead of re-fetching it
 * https://scryfall.com/docs/api
 */
const BASE = 'https://api.scryfall.com';
const HEADERS: Record<string, string> =
  Platform.OS === 'web'
    ? { Accept: 'application/json' }
    : { Accept: 'application/json', 'User-Agent': 'TCGScanFaox/1.0' };

let lastCall = 0;
export async function scryGet(path: string, body?: any): Promise<any> {
  return get(path, body);
}
async function get(path: string, body?: any): Promise<any> {
  const wait = Math.max(0, lastCall + 110 - Date.now());
  if (wait) await new Promise((r) => setTimeout(r, wait));
  lastCall = Date.now();
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(path.startsWith('http') ? path : BASE + path, {
      method: body ? 'POST' : 'GET',
      headers: body ? { ...HEADERS, 'Content-Type': 'application/json' } : HEADERS,
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`Scryfall ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

function num(v: any): number | null {
  const n = parseFloat(v);
  return isNaN(n) ? null : n;
}

/** Scryfall carries TCGplayer (USD), Cardmarket (EUR) and Cardhoarder (MTGO tix). */
export function scryPrices(c: any): PriceMap {
  const p = c.prices ?? {};
  const out: PriceMap = {};
  const usd = num(p.usd), usdF = num(p.usd_foil) ?? num(p.usd_etched);
  const eur = num(p.eur), eurF = num(p.eur_foil) ?? num(p.eur_etched);
  const tix = num(p.tix);
  if (usd != null || usdF != null) out.tcg = [usd, usdF];
  if (eur != null || eurF != null) out.cm = [eur, eurF];
  if (tix != null) out.ch = [tix, null];
  return out;
}

export function mapCard(c: any, foil = false): ScannedCard {
  const face = c.card_faces?.[0] ?? {};
  const back = c.card_faces?.[1];
  const img = c.image_uris?.normal ?? face.image_uris?.normal;
  const big = c.image_uris?.large ?? face.image_uris?.large;
  const small = c.image_uris?.small ?? face.image_uris?.small;
  const prices = scryPrices(c);
  const { n: pn, f: pf, from } = pick(prices, activeSource());
  return {
    uid: uid(),
    id: c.id,
    name: c.name,
    setCode: (c.set ?? '').toUpperCase(),
    setName: c.set_name ?? '',
    collectorNumber: c.collector_number ?? '',
    rarity: (c.rarity ?? 'common') as Rarity,
    foil,
    prices,
    priceFrom: from,
    priceNonfoil: pn,
    priceFoil: pf,
    priceUsd: foil ? pf ?? pn : pn ?? pf,
    image: img,
    imageSmall: small,
    imageLarge: big,
    // only true double-faced cards have a separate back image (split/adventure cards share one)
    imageBack: !c.image_uris ? back?.image_uris?.normal : undefined,
    imageBackLarge: !c.image_uris ? back?.image_uris?.large : undefined,
    artist: c.artist ?? face.artist,
    typeLine: c.type_line ?? face.type_line ?? '',
    manaCost: c.mana_cost ?? face.mana_cost ?? '',
    cmc: c.cmc ?? 0,
    colors: c.colors ?? face.colors ?? [],
    oracleText: c.oracle_text ?? face.oracle_text ?? '',
    scannedAt: Date.now(),
    lang: c.lang ?? 'en',
    printedName: c.lang && c.lang !== 'en' ? c.printed_name ?? face.printed_name ?? undefined : undefined,
    borderColor: c.border_color,
    frame: c.frame,
    year: parseInt(String(c.released_at ?? '').slice(0, 4), 10) || undefined,
    artCrop: c.image_uris?.art_crop ?? face.image_uris?.art_crop,
    game: 'mtg',
    flavorName: c.flavor_name ?? face.flavor_name ?? undefined,
    watermark: c.watermark ?? face.watermark ?? undefined,
    promoTypes: c.promo_types ?? undefined,
    setType: c.set_type ?? undefined,
    variant: mtgVariant(c),
    finishes: (c.finishes ?? ['nonfoil']).map((f: string) => (f === 'nonfoil' ? 'normal' : f === 'etched' ? 'etched' : 'foil')),
  };
}

/** Random paper card. `boost` biases toward cards worth $1+ so you see drops while testing. */
export async function randomCard(boost: boolean): Promise<any> {
  const q = boost && Math.random() < 0.35 ? 'game:paper usd>=1' : 'game:paper';
  return get(`/cards/random?q=${encodeURIComponent(q)}`);
}

/** Exact print lookup — what a real OCR scan of the bottom-left line (e.g. "MKM 0123") resolves to. */
export async function cardBySetNumber(set: string, number: string) {
  return mapCard(await get(`/cards/${set.toLowerCase()}/${encodeURIComponent(number)}`));
}

export async function cardByName(name: string) {
  return mapCard(await get(`/cards/named?fuzzy=${encodeURIComponent(name)}`));
}

export async function rulings(id: string): Promise<string[]> {
  try {
    const r = await get(`/cards/${id}/rulings`);
    return (r.data ?? []).slice(0, 4).map((x: any) => x.comment);
  } catch {
    return [];
  }
}

export async function legalities(name: string): Promise<Record<string, string> | null> {
  try {
    const c = await get(`/cards/named?fuzzy=${encodeURIComponent(name)}`);
    return c.legalities ?? null;
  } catch {
    return null;
  }
}

/** Name suggestions while the user types a correction. */
export async function autocomplete(q: string): Promise<string[]> {
  if (q.trim().length < 2) return [];
  const r = await get(`/cards/autocomplete?q=${encodeURIComponent(q.trim())}`);
  return (r.data ?? []).slice(0, 8);
}

/** Every printing of a card name, newest first — used to fix a wrong set. */
export async function printsOf(name: string): Promise<ScannedCard[]> {
  const q = `!"${name}" game:paper`;
  const r = await get(`/cards/search?q=${encodeURIComponent(q)}&unique=prints&order=released&dir=desc`);
  return (r.data ?? []).slice(0, 60).map((c: any) => mapCard(c, false));
}

/** Current prices for many cards at once (75 per request — Scryfall's limit). */
export async function pricesFor(ids: string[]): Promise<Record<string, PriceMap>> {
  const out: Record<string, PriceMap> = {};
  for (let i = 0; i < ids.length; i += 75) {
    const r = await get('/cards/collection', { identifiers: ids.slice(i, i + 75).map((id) => ({ id })) });
    (r.data ?? []).forEach((c: any) => (out[c.id] = scryPrices(c)));
  }
  return out;
}

/** Border, frame, year, language and art for cards scanned before those were stored. */
export async function detailsFor(ids: string[]): Promise<Record<string, Partial<ScannedCard>>> {
  const out: Record<string, Partial<ScannedCard>> = {};
  for (let i = 0; i < ids.length; i += 75) {
    const r = await get('/cards/collection', { identifiers: ids.slice(i, i + 75).map((id) => ({ id })) });
    (r.data ?? []).forEach((c: any) => {
      const m = mapCard(c);
      out[c.id] = { lang: m.lang, printedName: m.printedName, borderColor: m.borderColor, frame: m.frame, year: m.year, artCrop: m.artCrop };
    });
  }
  return out;
}

export async function setInfo(code: string): Promise<SetInfo> {
  const r = await get(`/sets/${code.toLowerCase()}`);
  return { code: code.toUpperCase(), name: r.name, count: r.printed_size ?? r.card_count };
}

/** Every card in a set (main collector numbers), for the "what am I missing" list. Max ~4 pages. */
export async function setCards(code: string): Promise<ScannedCard[]> {
  let url: string | null = `/cards/search?q=${encodeURIComponent(`set:${code.toLowerCase()} is:booster`)}&unique=prints&order=set`;
  const all: ScannedCard[] = [];
  let pages = 0;
  while (url && pages < 4) {
    const r: any = await get(url);
    all.push(...(r.data ?? []).map((c: any) => mapCard(c)));
    url = r.has_more ? r.next_page : null;
    pages++;
  }
  return all;
}

/**
 * What makes this printing special, in words: borderless, showcase, extended art, full art,
 * FNM / prerelease / judge promo, Secret Lair, serialized, retro frame, etched…
 */
export function mtgVariant(c: any): string | undefined {
  const tags: string[] = [];
  const fx: string[] = c.frame_effects ?? [];
  const pt: string[] = c.promo_types ?? [];
  if (c.border_color === 'borderless') tags.push('Borderless');
  if (fx.includes('showcase')) tags.push('Showcase');
  if (fx.includes('extendedart')) tags.push('Extended Art');
  if (c.full_art && c.border_color !== 'borderless') tags.push('Full Art');
  if (fx.includes('etched') || (c.finishes ?? []).includes('etched')) tags.push('Etched');
  if (c.frame === '1997' && Number(String(c.released_at).slice(0, 4)) > 2014) tags.push('Retro Frame');
  if (pt.includes('serialized')) tags.push('Serialized');
  if (pt.includes('fnm')) tags.push('FNM Promo');
  else if (pt.includes('prerelease')) tags.push('Prerelease');
  else if (pt.includes('judgegift')) tags.push('Judge Promo');
  else if (pt.includes('textured')) tags.push('Textured Foil');
  else if (pt.includes('galaxyfoil')) tags.push('Galaxy Foil');
  else if (pt.includes('surgefoil')) tags.push('Surge Foil');
  else if (pt.includes('stamped')) tags.push('Stamped');
  else if (c.promo && !pt.includes('boosterfun')) tags.push('Promo');
  if (String(c.set_type) === 'masterpiece') tags.push('Masterpiece');
  if (String(c.set).startsWith('sld')) tags.push('Secret Lair');
  if (String(c.collector_number ?? '').endsWith('★')) tags.push('★ Foil printing');
  return tags.length ? tags.join(' · ') : undefined;
}
