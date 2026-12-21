import type { ScannedCard } from '../types';
import { FINISH_LABEL } from '../games/types';

const MARK_LABEL: Record<string, string> = {
  fnm: 'FNM',
  dci: 'DCI',
  'mtg-watermark': 'MAGIC promo',
  arena: 'Arena',
  prerelease: 'Prerelease',
  datestamp: 'Date stamp',
  judge: 'Judge',
  gameday: 'Game Day',
  wpn: 'WPN',
  storechampionship: 'Store Champ.',
  league: 'League',
  buyabox: 'Buy-a-Box',
  release: 'Release',
  playerrewards: 'Player Rewards',
  promo: 'Promo',
  staff: 'Staff',
  pokemoncenter: 'Pokémon Center',
  championship: 'Championship',
  winner: 'Winner',
  blackstar: 'Black Star',
};

/** Short labels for what the scanner read on a card: language, promo marks, finish. */
export function cardTags(c: ScannedCard): string[] {
  const out: string[] = [];
  if (c.lang && c.lang !== 'en') out.push(c.lang.toUpperCase());
  for (const m of c.marks ?? []) if (MARK_LABEL[m]) out.push(MARK_LABEL[m]);
  if (c.finish && c.finish !== 'normal') out.push(FINISH_LABEL[c.finish]);
  else if (!c.finish && c.foil) out.push('Foil');
  return out;
}
