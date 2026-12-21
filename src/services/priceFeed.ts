import { useStore } from '../store';
import { PriceMap, SOURCE, activeSource } from './priceSources';

/**
 * Extra price sources (Card Kingdom retail + buylist, Cardsphere, Mana Pool)
 * from MTGJSON, pre-split by server/build-prices.mjs into 256 small files
 * named by the first two characters of the Scryfall id: 00.json … ff.json.
 * Each is ~25 KB. We fetch only the shards we need and keep them for the day.
 */
const cache = new Map<string, { day: string; data: Record<string, PriceMap> }>();
const today = () => new Date().toDateString();

async function shard(base: string, key: string) {
  const hit = cache.get(key);
  if (hit && hit.day === today()) return hit.data;
  const res = await fetch(`${base.replace(/\/$/, '')}/${key}.json`);
  if (!res.ok) throw new Error(`price feed ${res.status}`);
  const data = await res.json();
  cache.set(key, { day: today(), data });
  return data as Record<string, PriceMap>;
}

export const feedReady = () => !!useStore.getState().settings.priceFeedUrl.trim();
export const needsFeed = () => {
  const s = activeSource();
  return s !== 'auto' && SOURCE[s].feed === 'feed';
};

export async function feedPrices(ids: string[]): Promise<Record<string, PriceMap>> {
  const base = useStore.getState().settings.priceFeedUrl.trim();
  const out: Record<string, PriceMap> = {};
  if (!base) return out;
  const byShard = new Map<string, string[]>();
  ids.filter((id) => !id.startsWith('mock-')).forEach((id) => {
    const k = id.slice(0, 2).toLowerCase();
    byShard.set(k, [...(byShard.get(k) ?? []), id]);
  });
  for (const [k, list] of byShard) {
    try {
      const data = await shard(base, k);
      list.forEach((id) => data[id] && (out[id] = data[id]));
    } catch {}
  }
  return out;
}

/** After switching source or adding a feed URL: pull feed prices for everything you own. */
export async function refreshFromFeed() {
  const st = useStore.getState();
  const ids = [...new Set([...st.session, ...st.collections.flatMap((c) => c.cards)].map((c) => c.id))];
  const got = await feedPrices(ids);
  if (Object.keys(got).length) useStore.getState().applyPrices(got, true);
  return Object.keys(got).length;
}
