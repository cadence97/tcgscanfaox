import { Platform, Share } from 'react-native';
import { ScannedCard } from '../types';
import { FINISH_LABEL, GAME_NAME } from '../games/types';
import { nzd, shopPriceNzd } from './fx';

/**
 * Plain-text list in the format Moxfield / Archidekt / ManaBox import:
 *   2 Sol Ring (CMM) 410
 *   1 Counterspell (MH2) 267 *F*
 */
export function toDeckList(cards: { card: ScannedCard; qty: number }[]) {
  return cards.map(({ card, qty }) => `${qty} ${card.name} (${card.setCode}) ${card.collectorNumber}${card.foil ? ' *F*' : ''}`).join('\n');
}

export function groupCards(cards: ScannedCard[]) {
  const m = new Map<string, { card: ScannedCard; qty: number }>();
  cards.forEach((c) => {
    const k = `${c.id}|${c.finish ?? c.foil}|${c.condition ?? 'NM'}|${c.lang ?? 'en'}`;
    const e = m.get(k);
    if (e) e.qty++;
    else m.set(k, { card: c, qty: 1 });
  });
  return [...m.values()].sort((a, b) => a.card.name.localeCompare(b.card.name));
}

const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;

/**
 * CSV for spreadsheets and the faoxtcg.co.nz card import. Every game in one file:
 * Game, Variant and Finish say exactly which printing it is; Shop price NZD is the
 * market price in NZ dollars with the NZ$0.50 sleeve minimum applied.
 */
export function toCSV(cards: ScannedCard[]) {
  const rows = groupCards(cards).map(({ card, qty }) =>
    [
      qty,
      q(GAME_NAME[card.game ?? 'mtg']),
      q(card.name),
      q(card.setCode),
      q(card.setName),
      q(card.collectorNumber),
      q(card.rarityText ?? card.rarity),
      q(card.variant ?? ''),
      q(FINISH_LABEL[card.finish ?? (card.foil ? 'foil' : 'normal')]),
      card.condition ?? 'NM',
      (card.lang ?? 'en').toUpperCase(),
      card.priceUsd ?? '',
      nzd(card.priceUsd) ?? '',
      shopPriceNzd(card.priceUsd) ?? '',
      card.tcgplayerId ?? '',
      q(card.imageLarge ?? card.image ?? ''),
      card.needsCheck ? 'check' : '',
    ].join(',')
  );
  return ['Quantity,Game,Name,Set,Set name,Number,Rarity,Variant,Finish,Condition,Language,Price USD,Price NZD,Shop price NZD,TCGplayer ID,Image,Check', ...rows].join('\n');
}

export async function shareText(title: string, text: string) {
  if (Platform.OS === 'web') {
    try {
      await (navigator as any).clipboard?.writeText(text);
      // eslint-disable-next-line no-alert
      window.alert('Copied to clipboard');
    } catch {}
    return;
  }
  await Share.share({ title, message: text });
}

/** The scan log as CSV (Profile → Scan log). tools/eval-scanlog.ts reads this. */
export function scanLogCSV(log: import('../types').ScanLogEntry[]) {
  const cols = ['at', 'game', 'how', 'name', 'set', 'number', 'variant', 'lang', 'marks', 'foil', 'needsCheck', 'close', 'd', 'ms', 'sharp', 'glare', 'refinedTo', 'correctedTo', 'correctedName', 'correctedLang', 'correctedFoil', 'id'] as const;
  const cell = (v: unknown) => (v == null ? '' : `"${String(v).replace(/"/g, '""')}"`);
  const rows = log.map((e) => cols.map((c) => (c === 'at' ? cell(new Date(e.at).toISOString()) : c === 'd' || c === 'glare' ? cell(e[c] == null ? null : (e[c] as number).toFixed(3)) : c === 'sharp' ? cell(e.sharp == null ? null : Math.round(e.sharp)) : cell((e as any)[c]))).join(','));
  return [cols.join(','), ...rows].join('\n');
}
