import { ScannedCard, DropTier } from '../types';
import { mapCard, randomCard } from './scryfall';
import { mockScan } from './mockCards';
import { feedPrices, feedReady, needsFeed } from './priceFeed';
import { withPrice } from '../store';

/**
 * Scanner contract. The UI only ever calls `scanner.scan()`.
 *
 * MOCK (default, works in any emulator): pulls a real random card from Scryfall
 * (real name/set/rarity/price/art) and falls back to an offline pool.
 *
 * REAL (production) — swap `scan()` for:
 *   1. Grab a frame (react-native-vision-camera).
 *   2. On-device OCR (ML Kit text recognition — free, offline).
 *   3. Read the bottom-left line on modern cards: "0123/0287 R  MKM • EN"
 *      → collector number, rarity letter, set code → cardBySetNumber(set, num).
 *      Older cards: OCR the title line → cardByName(title) (fuzzy).
 *   4. Foil: sample several frames while the card moves; a foil shows
 *      high-variance specular highlights / rainbow hue shift. Keep the
 *      user-tap toggle as the override (no detector is 100%).
 */
export interface ScanOptions {
  boostDrops: boolean;
  offline?: boolean;
}

let online = true;

export const scanner = {
  async scan(opts: ScanOptions): Promise<ScannedCard> {
    if (online && !opts.offline) {
      try {
        const raw = await randomCard(opts.boostDrops);
        const canFoil = (raw.finishes ?? []).includes('foil');
        const canNon = (raw.finishes ?? ['nonfoil']).includes('nonfoil');
        const foil = canFoil && (!canNon || Math.random() < 0.12);
        let card = mapCard(raw, foil);
        // pricing from Card Kingdom etc? top up from the feed (cached shard, usually instant)
        if (needsFeed() && feedReady()) {
          const extra = (await feedPrices([card.id]))[card.id];
          if (extra) card = withPrice({ ...card, prices: { ...card.prices, ...extra } });
        }
        return card;
      } catch {
        online = false; // stop hammering; retry occasionally
        setTimeout(() => (online = true), 30_000);
      }
    }
    await new Promise((r) => setTimeout(r, 250));
    return mockScan(opts.boostDrops);
  },
};

export function tierFor(price: number | null, threshold: number): DropTier {
  const p = price ?? 0;
  if (p < threshold) return 'bulk';
  if (p >= 50) return 'jackpot';
  if (p >= 10) return 'legendary';
  if (p >= Math.max(3, threshold * 2)) return 'epic';
  return 'rare';
}

export const TIER_META: Record<DropTier, { label: string; color: string; xp: number; quips: string[] }> = {
  bulk: { label: 'Bulk', color: '#9A8F7A', xp: 1, quips: [] },
  rare: {
    label: 'Rare Drop',
    color: '#7FB2D9',
    xp: 10,
    quips: ['Into the binder it goes.', 'Not bulk. Not today.', 'Worth the sleeve.', 'Keep that one face-up.'],
  },
  epic: {
    label: 'Epic Drop',
    color: '#B68BE0',
    xp: 25,
    quips: ['Now we are talking.', 'That one pays for the box.', 'Someone traded this away?', 'Sleeve it twice.'],
  },
  legendary: {
    label: 'Legendary Drop',
    color: '#E9C15C',
    xp: 60,
    quips: ['Hands off the table.', 'Toploader. Now.', 'The bulk gods smile on you.'],
  },
  jackpot: {
    label: 'Jackpot',
    color: '#F08A5D',
    xp: 150,
    quips: ['Stop scanning. Breathe.', 'Tell nobody where you bought this lot.', 'This one pays for the shop.'],
  },
};
