/**
 * The four games TCGScanFaox reads. Magic keeps its original pipeline (src/scan/match.ts);
 * the others plug in through the GameReader interface below.
 */
export type Game = 'mtg' | 'pokemon' | 'onepiece' | 'riftbound';

export const GAMES: { id: Game; name: string; short: string; color: string }[] = [
  { id: 'mtg', name: 'Magic: The Gathering', short: 'MTG', color: '#C9A24A' },
  { id: 'pokemon', name: 'Pokémon', short: 'PKMN', color: '#E8C93A' },
  { id: 'onepiece', name: 'One Piece', short: 'OP', color: '#D9483B' },
  { id: 'riftbound', name: 'Riftbound', short: 'RB', color: '#4FB6C9' },
];

export const GAME_NAME: Record<Game, string> = Object.fromEntries(GAMES.map((g) => [g.id, g.name])) as any;

/**
 * How the card's surface is finished. Magic uses nonfoil / foil / etched;
 * Pokémon uses normal / holo / reverse; One Piece and Riftbound use normal / foil.
 */
export type Finish = 'normal' | 'foil' | 'holo' | 'reverse' | 'etched';

export const FINISH_LABEL: Record<Finish, string> = {
  normal: 'Normal',
  foil: 'Foil',
  holo: 'Holo',
  reverse: 'Reverse holo',
  etched: 'Etched foil',
};

/** True for any shiny finish (what the old `foil` boolean meant). */
export const isShiny = (f: Finish | undefined) => !!f && f !== 'normal';

/** A line of text placed on the card: u left→right, v top→bottom (0..1). */
export interface PlacedLine {
  t: string;
  u: number;
  v: number;
  /** line height as a share of the card height */
  rh: number;
}

/** One printing a reader thinks the card could be, before the artwork check. */
export interface Candidate {
  /** stable id for this exact printing (TCGdex id, OPTCG image id, Riftcodex id) */
  id: string;
  name: string;
  setCode: string;
  setName: string;
  number: string;
  rarity: string;
  /** "Parallel", "Alternate Art", "Manga", "SP", "Special Illustration Rare", "Signature"… */
  variant?: string;
  /** a full image of this printing, for matching by picture */
  image?: string;
  imageLarge?: string;
  /** finishes this printing exists in, cheapest first */
  finishes: Finish[];
  /** USD price per finish, where known */
  usd: Partial<Record<Finish, number | null>>;
  /** EUR (Cardmarket) per finish, where known */
  eur?: Partial<Record<Finish, number | null>>;
  tcgplayerId?: number;
  artist?: string;
  year?: number;
  typeLine?: string;
  text?: string;
  /** vintage markers: "1st Edition", "Shadowless", "WOTC" … */
  era?: string;
}
