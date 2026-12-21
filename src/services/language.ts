import type { ScannedCard } from '../types';
import { mapCard, scryGet } from './scryfall';
import type { Lang } from '../scan/details';
import { useStore } from '../store';

/**
 * Language and price. TCGplayer prices English cards; other languages usually sell for a
 * different amount. So:
 *   1. Magic: look up the printing in the detected language on Scryfall (its own name and
 *      picture, and its own price when Scryfall has one).
 *   2. Otherwise price it as the English printing × the language's factor (Profile →
 *      Language prices). The card shows "est." so you know it's an estimate.
 * The factors are starting points for NZ singles; change them to match what you see sell.
 */
export const DEFAULT_LANG_FACTORS: Record<string, number> = {
  en: 1,
  de: 0.8,
  fr: 0.8,
  it: 0.75,
  es: 0.75,
  pt: 0.7,
  ja: 1.0,
  ko: 0.7,
  zhs: 0.6,
  zht: 0.6,
  ru: 0.7,
};

export function langFactor(lang: string | undefined | null): number {
  if (!lang || lang === 'en') return 1;
  let f: Record<string, number> = DEFAULT_LANG_FACTORS;
  try {
    f = { ...DEFAULT_LANG_FACTORS, ...(useStore.getState().settings.langFactors ?? {}) };
  } catch {}
  return f[lang] ?? 1;
}

/** The same printing in another language (Magic via Scryfall; other games by factor). */
export async function inLanguage(card: ScannedCard, lang: Lang | null): Promise<ScannedCard> {
  if (!lang || lang === (card.lang ?? 'en')) return card;
  if ((card.game ?? 'mtg') === 'mtg' && card.setCode && card.collectorNumber) {
    try {
      const f = await scryGet(`/cards/${card.setCode.toLowerCase()}/${encodeURIComponent(card.collectorNumber)}/${lang}`);
      const m = mapCard(f, card.foil);
      const own = card.foil ? m.priceFoil : m.priceNonfoil;
      if (own != null) return { ...m, uid: card.uid, scannedAt: card.scannedAt, condition: card.condition, langFactor: 1 };
      // no price of its own: the English prices × the language factor
      return { ...m, uid: card.uid, scannedAt: card.scannedAt, condition: card.condition, prices: card.prices, priceNonfoil: card.priceNonfoil, priceFoil: card.priceFoil, priceUsd: card.priceUsd, priceFrom: card.priceFrom, langFactor: langFactor(lang) };
    } catch {
      // that language wasn't printed (or no data): keep the English printing, note the language
    }
  }
  return { ...card, lang, langFactor: langFactor(lang) };
}
