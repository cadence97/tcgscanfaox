import AsyncStorage from '@react-native-async-storage/async-storage';
import { feedBase } from '../config/feed';

/**
 * USD → NZD, refreshed once a day. Prices are stored in US dollars (what TCGplayer
 * quotes); the app shows NZ dollars when Sanctum → "Show NZ dollars" is on.
 *
 * Sources, first that answers: the price feed's fx.json (built daily by the GitHub
 * Action), then Frankfurter (free, European Central Bank rates, no key).
 */
const KEY = 'tcgscanfaox.fx.v1';
let rate = 1.7; // a sane fallback until the first fetch
let day = '';

export const usdToNzd = () => rate;
export const fxDay = () => day;

/** The FaoxTCG minimum: every single goes in a sleeve, so nothing sells under NZ$0.50. */
export const SHOP_MIN_NZD = 0.5;

export const nzd = (usd: number | null | undefined) => (usd == null ? null : Math.round(usd * rate * 100) / 100);
export const shopPriceNzd = (usd: number | null | undefined) => {
  const n = nzd(usd);
  return n == null ? null : Math.max(SHOP_MIN_NZD, n);
};

export async function loadFx(feedUrl?: string): Promise<number> {
  const now = new Date().toISOString().slice(0, 10);
  try {
    const saved = JSON.parse((await AsyncStorage.getItem(KEY)) ?? 'null');
    if (saved?.rate) {
      rate = saved.rate;
      day = saved.day;
      if (saved.day === now) return rate;
    }
  } catch {}
  const tries = [
    `${feedBase(feedUrl)}/fx.json`,
    'https://api.frankfurter.app/latest?from=USD&to=NZD',
  ].filter(Boolean) as string[];
  for (const url of tries) {
    try {
      const r = await fetch(url);
      if (!r.ok) continue;
      const j = await r.json();
      const v = j.usdNzd ?? j.rates?.NZD;
      if (v > 0.5 && v < 5) {
        rate = v;
        day = now;
        await AsyncStorage.setItem(KEY, JSON.stringify({ rate, day })).catch(() => {});
        return rate;
      }
    } catch {}
  }
  return rate;
}
