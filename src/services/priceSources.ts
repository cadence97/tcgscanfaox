/**
 * Where prices come from.
 *
 * "scryfall" sources come free with every card lookup (no setup).
 * "feed" sources come from MTGJSON's daily price file, which is far too big
 * for a phone. server/build-prices.mjs boils it down into small shards you
 * host for free (GitHub Pages); paste that URL in Sanctum to unlock them.
 */
let ACTIVE: SourceId = 'auto';
/** The source the whole app is pricing from right now (kept in sync by the store). */
export const activeSource = () => ACTIVE;
export const setActiveSource = (s: SourceId) => (ACTIVE = s);

export type PriceKey = 'tcg' | 'cm' | 'ch' | 'ck' | 'ckb' | 'cs' | 'mp';
export type SourceId = 'auto' | PriceKey;
export type Currency = 'USD' | 'EUR' | 'TIX';

/** [non-foil, foil] for each source */
export type PriceMap = Partial<Record<PriceKey, [number | null, number | null]>>;

export interface Source {
  id: PriceKey;
  name: string;
  site: string;
  kind: string; // what the number means
  currency: Currency;
  feed: 'scryfall' | 'feed';
}

export const SOURCES: Source[] = [
  { id: 'tcg', name: 'TCGplayer', site: 'tcgplayer.com', kind: 'Market price from recent US sales', currency: 'USD', feed: 'scryfall' },
  { id: 'cm', name: 'Cardmarket', site: 'cardmarket.com', kind: 'Trend price, the EU standard', currency: 'EUR', feed: 'scryfall' },
  { id: 'ch', name: 'Cardhoarder', site: 'cardhoarder.com', kind: 'Magic Online (digital) price', currency: 'TIX', feed: 'scryfall' },
  { id: 'ck', name: 'Card Kingdom', site: 'cardkingdom.com', kind: 'Retail, what they sell it for', currency: 'USD', feed: 'feed' },
  { id: 'ckb', name: 'Card Kingdom buylist', site: 'cardkingdom.com', kind: 'Cash they pay you for it', currency: 'USD', feed: 'feed' },
  { id: 'cs', name: 'Cardsphere', site: 'cardsphere.com', kind: 'Trade-network price', currency: 'USD', feed: 'feed' },
  { id: 'mp', name: 'Mana Pool', site: 'manapool.com', kind: 'US marketplace price', currency: 'USD', feed: 'feed' },
];

export const SOURCE: Record<PriceKey, Source> = Object.fromEntries(SOURCES.map((s) => [s.id, s])) as any;

/** Auto: the price nearly everyone quotes (TCGplayer Market), then whichever paper source has one. */
export const AUTO_ORDER: PriceKey[] = ['tcg', 'mp', 'ck', 'cs', 'cm'];

export const SYMBOL: Record<Currency, string> = { USD: '$', EUR: '€', TIX: 'tix ' };

export function currencyOf(src: SourceId): Currency {
  return src === 'auto' ? 'USD' : SOURCE[src].currency;
}

/** Pick [non-foil, foil] for a source. Auto walks AUTO_ORDER until one has a number. */
export function pick(prices: PriceMap | undefined, src: SourceId): { n: number | null; f: number | null; from: PriceKey | null } {
  if (!prices) return { n: null, f: null, from: null };
  if (src !== 'auto') {
    const p = prices[src];
    return { n: p?.[0] ?? null, f: p?.[1] ?? null, from: p ? src : null };
  }
  for (const k of AUTO_ORDER) {
    // Auto stays in dollars, so it never silently mixes in euros
    if (SOURCE[k].currency !== 'USD') continue;
    const p = prices[k];
    if (p && (p[0] != null || p[1] != null)) return { n: p[0], f: p[1], from: k };
  }
  return { n: null, f: null, from: null };
}
