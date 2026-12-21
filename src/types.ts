import type { Finish, Game } from './games/types';
import type { PriceMap, PriceKey } from './services/priceSources';

export type Condition = 'NM' | 'LP' | 'MP' | 'HP' | 'DMG';
export type ConfettiKind = 'mana' | 'runes' | 'hoard' | 'sparks' | 'starfall';

export type Rarity = 'common' | 'uncommon' | 'rare' | 'mythic' | 'special' | 'bonus';

/** A single physical card the scanner identified. */
export interface ScannedCard {
  uid: string; // unique per physical copy
  id: string; // scryfall id
  name: string;
  setCode: string;
  setName: string;
  collectorNumber: string;
  rarity: Rarity;
  foil: boolean;
  condition?: Condition;
  watchBase?: number | null; // price-watch baseline (set when filed, reset after an alert)
  priceUsd: number | null; // adjusted for foil + condition
  prices?: PriceMap; // every source we know for this print
  priceFrom?: PriceKey | null; // which source the shown price came from
  priceNonfoil: number | null; // from the active source
  priceFoil: number | null;
  image?: string;
  imageSmall?: string; // 146px wide, for thumbnails
  imageLarge?: string;
  imageBack?: string; // second face of double-faced cards
  imageBackLarge?: string;
  artist?: string;
  typeLine: string;
  manaCost: string;
  cmc: number;
  colors: string[];
  oracleText?: string;
  scannedAt: number;
  /** Scryfall language code ('en', 'de', 'ja'…) */
  lang?: string;
  /** the name as printed, for non-English cards */
  printedName?: string;
  borderColor?: string; // 'black' | 'white' | 'borderless' | 'silver' | 'gold'
  frame?: string; // '1993' | '1997' | '2003' | '2015' | 'future'
  year?: number;
  /** ticked when this copy was bought on its own, not pulled from bulk (kept out of Best hits) */
  single?: boolean;
  /** the art alone, for matching the printing by its picture */
  artCrop?: string;

  // ---- TCGScanFaox 2: every game
  /** which game; missing means Magic (cards saved before 2.0) */
  game?: Game;
  /** Magic: Scryfall's watermark ("fnm", "dci", "mtg"…), promo types and set type, for promo matching */
  watermark?: string;
  promoTypes?: string[];
  setType?: string;
  /** the name printed on Universes Beyond / Secret Lair cards ("Benedikta Harman") */
  flavorName?: string;
  /** the game's own rarity as printed ("SEC", "Special illustration rare", "Epic") */
  rarityText?: string;
  /** exact surface finish; `foil` stays in sync (true for any shiny finish) */
  finish?: Finish;
  /** finishes this printing exists in */
  finishes?: Finish[];
  /** USD price per finish (Pokémon normal / holo / reverse, etc.) */
  finishPrices?: Partial<Record<Finish, number | null>>;
  /** Alternate Art, Parallel, Manga, SP, Special Illustration Rare, Signature, Showcase… */
  variant?: string;
  /** vintage / era markers (1st Edition, WOTC, shadowless) */
  era?: string;
  tcgplayerId?: number;
  /** the scanner wasn't sure of the printing or finish: ask before pricing it for sale */
  needsCheck?: boolean;
  /** what the foil detector saw, 0..1 */
  finishConfidence?: number;
  /** the user set the finish by hand: the detector leaves it alone */
  finishLocked?: boolean;
  /** price multiplier for the card's language (1 = priced in its own language or English) */
  langFactor?: number;
  /** promo marks the scanner saw (fnm, dci, mtg-watermark, prerelease, stamps…) */
  marks?: string[];
  /** how the scanner found it (for the scan log; dropped when filed) */
  scanMeta?: { how: 'picture' | 'text' | 'code'; d?: number; ms?: number; sharp?: number; glare?: number };
  /** when the scanner wasn't sure: the next-closest printings, best first (max 5) */
  alternatives?: ScannedCard[];
}

export interface Collection {
  id: string;
  name: string;
  color: string;
  createdAt: number;
  cards: ScannedCard[];
}

export type DeckFormat = 'Commander' | 'Standard' | 'Modern' | 'Pioneer' | 'Casual';

export interface DeckEntry {
  key: string; // `${id}|${foil}` card print identity
  card: ScannedCard;
  qty: number;
}

export interface Deck {
  id: string;
  name: string;
  format: DeckFormat;
  createdAt: number;
  entries: DeckEntry[];
}

export interface ChatMsg {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  card?: ScannedCard;
}

export type DropTier = 'bulk' | 'rare' | 'epic' | 'legendary' | 'jackpot';

export interface PriceAlert {
  id: string;
  cardId: string;
  name: string;
  setCode: string;
  foil: boolean;
  image?: string;
  from: number;
  to: number;
  at: number;
  seen: boolean;
}

export interface SetInfo {
  code: string;
  name: string;
  count: number; // printed cards in the set
}

/**
 * One line of the scan log: what the scanner decided and whether you changed it later.
 * Exported from Profile as CSV; tools/eval-scanlog.ts turns it into accuracy / speed numbers.
 */
export interface ScanLogEntry {
  uid: string;
  at: number;
  game: string;
  how: string;
  id: string;
  name: string;
  set: string;
  number: string;
  variant?: string;
  lang?: string;
  marks?: string;
  foil: boolean;
  needsCheck: boolean;
  close: number;
  d?: number;
  ms?: number;
  sharp?: number;
  glare?: number;
  /** the scanner's own detail look changed it to this */
  refinedTo?: string;
  /** you changed it to this (printing id), or its language / finish */
  correctedTo?: string;
  correctedName?: string;
  correctedLang?: string;
  correctedFoil?: boolean;
}
