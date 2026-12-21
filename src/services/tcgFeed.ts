import { useStore } from '../store';
import { feedBase } from '../config/feed';

/**
 * TCGplayer prices for every game, from the TCGCSV mirror, boiled down by
 * server/build-tcg-prices.mjs into 256 small files keyed by TCGplayer product id:
 *
 *   <feed>/tcg/<hh>.json   { "<productId>": { "n": 0.25, "f": 1.1, "h": 3.2, "r": 0.9, "e": 40 } }
 *   <feed>/fx.json         { "usdNzd": 1.71, "day": "2026-12-21" }
 *
 * hh = productId % 256 as two hex digits. n normal, f foil, h holofoil, r reverse holo,
 * e 1st edition (highest). Same feed URL as the Magic price feed (Sanctum → Prices).
 */
export interface FeedPrice {
  normal: number | null;
  foil: number | null;
  holo: number | null;
  reverse: number | null;
  firstEd: number | null;
}

const cache = new Map<string, { day: string; data: Record<string, any> }>();
const today = () => new Date().toDateString();

export const shardOf = (productId: number) => (productId % 256).toString(16).padStart(2, '0');

function base(): string {
  try {
    return feedBase(useStore.getState().settings.priceFeedUrl);
  } catch {
    return feedBase('');
  }
}

async function shard(url: string, key: string) {
  const hit = cache.get(key);
  if (hit && hit.day === today()) return hit.data;
  const res = await fetch(`${url}/tcg/${key}.json`);
  if (!res.ok) throw new Error(`tcg feed ${res.status}`);
  const data = await res.json();
  cache.set(key, { day: today(), data });
  return data as Record<string, any>;
}

export async function feedFor(productId: number): Promise<FeedPrice | null> {
  const url = base();
  if (!url || !productId) return null;
  const row = (await shard(url, shardOf(productId)))[String(productId)];
  if (!row) return null;
  return { normal: row.n ?? null, foil: row.f ?? null, holo: row.h ?? null, reverse: row.r ?? null, firstEd: row.e ?? null };
}
