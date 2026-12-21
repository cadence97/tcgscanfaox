import { ScannedCard, Rarity } from '../types';
import { uid } from './scryfall';
import { activeSource, pick } from './priceSources';

/**
 * Offline sample pool used when Scryfall can't be reached (airplane mode,
 * emulator without network). Prices are SAMPLE values for testing only.
 * Weighted so most "scans" are bulk, like a real bulk box.
 */
type Row = [string, string, string, string, Rarity, number, number, string, string, number, string];
// name, set, setName, number, rarity, usd, usdFoil, type, cost, cmc, colors
const POOL: Row[] = [
  ['Llanowar Elves', 'DOM', 'Dominaria', '168', 'common', 0.25, 1.1, 'Creature — Elf Druid', '{G}', 1, 'G'],
  ['Shock', 'M21', 'Core Set 2021', '159', 'common', 0.08, 0.4, 'Instant', '{R}', 1, 'R'],
  ['Cancel', 'M19', 'Core Set 2019', '47', 'common', 0.03, 0.2, 'Instant', '{1}{U}{U}', 3, 'U'],
  ['Grizzly Bears', '10E', 'Tenth Edition', '268', 'common', 0.1, 0.5, 'Creature — Bear', '{1}{G}', 2, 'G'],
  ['Divination', 'M20', 'Core Set 2020', '51', 'common', 0.03, 0.15, 'Sorcery', '{2}{U}', 3, 'U'],
  ['Pacifism', 'M20', 'Core Set 2020', '32', 'common', 0.05, 0.3, 'Enchantment — Aura', '{1}{W}', 2, 'W'],
  ['Murder', 'M20', 'Core Set 2020', '109', 'common', 0.1, 0.5, 'Instant', '{1}{B}{B}', 3, 'B'],
  ['Giant Growth', 'M20', 'Core Set 2020', '177', 'common', 0.05, 0.3, 'Instant', '{G}', 1, 'G'],
  ['Lightning Strike', 'M19', 'Core Set 2019', '152', 'common', 0.06, 0.3, 'Instant', '{1}{R}', 2, 'R'],
  ['Mind Rot', 'M19', 'Core Set 2019', '107', 'common', 0.03, 0.2, 'Sorcery', '{2}{B}', 3, 'B'],
  ['Evolving Wilds', 'MKM', 'Murders at Karlov Manor', '256', 'common', 0.12, 0.6, 'Land', '', 0, ''],
  ['Arcane Signet', 'CMM', 'Commander Masters', '370', 'common', 0.6, 2.5, 'Artifact', '{2}', 2, ''],
  ['Swiftfoot Boots', 'CMM', 'Commander Masters', '411', 'uncommon', 0.9, 3.0, 'Artifact — Equipment', '{2}', 2, ''],
  ['Counterspell', 'MH2', 'Modern Horizons 2', '267', 'uncommon', 0.85, 3.2, 'Instant', '{U}{U}', 2, 'U'],
  ['Kodama\'s Reach', 'CMM', 'Commander Masters', '308', 'common', 0.3, 1.2, 'Sorcery — Arcane', '{2}{G}', 3, 'G'],
  ['Serra Angel', 'DMU', 'Dominaria United', '33', 'uncommon', 0.08, 0.35, 'Creature — Angel', '{3}{W}{W}', 5, 'W'],
  ['Rampant Growth', 'M21', 'Core Set 2021', '197', 'common', 0.2, 0.9, 'Sorcery', '{1}{G}', 2, 'G'],
  ['Opt', 'DOM', 'Dominaria', '60', 'common', 0.1, 0.6, 'Instant', '{U}', 1, 'U'],
  ['Duress', 'M21', 'Core Set 2021', '96', 'common', 0.1, 0.5, 'Sorcery', '{B}', 1, 'B'],
  ['Prodigal Pyromancer', 'M12', 'Magic 2012', '151', 'uncommon', 0.15, 1.0, 'Creature — Human Wizard', '{2}{R}', 3, 'R'],
  ['Thrill of Possibility', 'ELD', 'Throne of Eldraine', '146', 'common', 0.04, 0.2, 'Instant', '{1}{R}', 2, 'R'],
  ['Sol Ring', 'CMM', 'Commander Masters', '410', 'uncommon', 1.6, 6.5, 'Artifact', '{1}', 1, ''],
  ['Cultivate', 'M21', 'Core Set 2021', '177', 'common', 0.35, 1.5, 'Sorcery', '{2}{G}', 3, 'G'],
  ['Swords to Plowshares', 'CMM', 'Commander Masters', '52', 'uncommon', 1.4, 4.0, 'Instant', '{W}', 1, 'W'],
  ['Talisman of Dominance', 'MH1', 'Modern Horizons', '233', 'uncommon', 1.9, 6.0, 'Artifact', '{2}', 2, ''],
  ['Heliod, Sun-Crowned', 'THB', 'Theros Beyond Death', '18', 'mythic', 3.2, 9.0, 'Legendary Enchantment Creature — God', '{2}{W}', 3, 'W'],
  ['Thalia, Guardian of Thraben', 'DKA', 'Dark Ascension', '24', 'rare', 4.5, 22.0, 'Legendary Creature — Human Soldier', '{1}{W}', 2, 'W'],
  ['Smothering Tithe', 'RNA', 'Ravnica Allegiance', '22', 'rare', 14.0, 30.0, 'Enchantment', '{3}{W}', 4, 'W'],
  ['Rhystic Study', 'PCY', 'Prophecy', '45', 'common', 28.0, 60.0, 'Enchantment', '{2}{U}', 3, 'U'],
  ['The One Ring', 'LTR', 'The Lord of the Rings: Tales of Middle-earth', '246', 'mythic', 55.0, 85.0, 'Legendary Artifact', '{4}', 4, ''],
  ['Ragavan, Nimble Pilferer', 'MH2', 'Modern Horizons 2', '138', 'mythic', 48.0, 70.0, 'Legendary Creature — Monkey Pirate', '{R}', 1, 'R'],
  ['Mana Crypt', 'EMA', 'Eternal Masters', '225', 'mythic', 180.0, 320.0, 'Artifact', '{0}', 0, ''],
  ['Dockside Extortionist', 'C19', 'Commander 2019', '24', 'rare', 38.0, 60.0, 'Creature — Goblin Pirate', '{1}{R}', 2, 'R'],
  ['Birds of Paradise', 'M12', 'Magic 2012', '165', 'rare', 7.0, 25.0, 'Creature — Bird', '{G}', 1, 'G'],
  ['Thoughtseize', 'THS', 'Theros', '107', 'rare', 12.0, 28.0, 'Sorcery', '{B}', 1, 'B'],
  ['Path to Exile', 'CON', 'Conflux', '15', 'uncommon', 2.4, 15.0, 'Instant', '{W}', 1, 'W'],
];
// Rough weights: mostly bulk, a few mid, rare jackpots.
function weight(usd: number) {
  if (usd < 0.5) return 30;
  if (usd < 1) return 10;
  if (usd < 3) return 4;
  if (usd < 10) return 2;
  if (usd < 50) return 0.8;
  return 0.25;
}
const TOTAL = POOL.reduce((s, r) => s + weight(r[5]), 0);

/** Sample pool only has TCGplayer-style USD numbers. */
function priced(usd: number, usdFoil: number, foil: boolean) {
  const prices = { tcg: [usd, usdFoil] as [number, number] };
  const { n, f, from } = pick(prices, activeSource());
  return { prices, priceFrom: from, priceNonfoil: n, priceFoil: f, priceUsd: foil ? f ?? n : n ?? f };
}

function rowToCard(r: Row, foil = false): ScannedCard {
  const [name, set, setName, number, rarity, usd, usdFoil, type, cost, cmc, colors] = r;
  return {
    uid: uid(), id: `mock-${set}-${number}`, name, setCode: set, setName, collectorNumber: number, rarity, foil,
    ...priced(usd, usdFoil, foil),
    typeLine: type, manaCost: cost, cmc, colors: colors ? colors.split('') : [], scannedAt: Date.now(),
  };
}

/** Offline fallbacks for the fix-a-scan sheet. */
export function mockNames(q: string) {
  const l = q.toLowerCase();
  return [...new Set(POOL.filter((r) => r[0].toLowerCase().includes(l)).map((r) => r[0]))].slice(0, 8);
}
export function mockPrints(name: string) {
  return POOL.filter((r) => r[0] === name).map((r) => rowToCard(r));
}

export function mockScan(boost: boolean): ScannedCard {
  let pick: Row;
  if (boost && Math.random() < 0.3) {
    const good = POOL.filter((r) => r[5] >= 1);
    pick = good[Math.floor(Math.random() * good.length)];
  } else {
    let x = Math.random() * TOTAL;
    pick = POOL[0];
    for (const r of POOL) {
      x -= weight(r[5]);
      if (x <= 0) {
        pick = r;
        break;
      }
    }
  }
  const [name, set, setName, number, rarity, usd, usdFoil, type, cost, cmc, colors] = pick;
  const foil = Math.random() < 0.12;
  return {
    uid: uid(),
    id: `mock-${set}-${number}`,
    name,
    setCode: set,
    setName,
    collectorNumber: number,
    rarity,
    foil,
    ...priced(usd, usdFoil, foil),
    typeLine: type,
    manaCost: cost,
    cmc,
    colors: colors ? colors.split('') : [],
    scannedAt: Date.now(),
  };
}
