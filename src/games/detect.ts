import type { Game, PlacedLine } from './types';

/**
 * Which game is this card from? Each game prints tell-tale text, and the text reader
 * sees it long before we know the card itself:
 *
 *  - One Piece:  a card code like "OP05-119", "ST10-006", "EB01-012", "PRB01-001", "P-043";
 *                "DON!!", "Counter", "Life", "Trigger".
 *  - Pokémon:    "HP 120", "Weakness", "Resistance", "Retreat", "©2024 Pokémon / Nintendo /
 *                Creatures / GAME FREAK", "Basic", "Stage 1", "Trainer".
 *  - Riftbound:  set + number "OGN • 257/298", "UNL 229* / 219"; "Riot Games", "Might",
 *                "Legend", "Battlefield", "Rune".
 *  - Magic:      the "SET • EN" footer, "Wizards of the Coast", "Illus.", type lines like
 *                "Creature —", "Instant", "Sorcery", "Legendary".
 *
 * Pure function: returns a score per game and the winner (or null if nothing stood out).
 */
export const OP_CODE = /\b(OP|ST|EB|PRB)\s?-?\s?(\d{2})\s?-\s?(\d{3})\b|\bP\s?-\s?(\d{3})\b/i;
export const RB_SETS = ['OGN', 'OGS', 'SFD', 'UNL', 'VEN', 'RAD', 'ARC'];
export const RB_CODE = new RegExp(`\\b(${RB_SETS.join('|')})\\s*[•·*.,\\-–]?\\s*(\\d{1,3})([a-z*]?)\\s*\\/\\s*(\\d{2,3})\\b`, 'i');
/** "136/189", "230/198", "TG12/TG30", "SV045/SV094", "GG35/GG70", "SWSH050" */
export const PKMN_NUM = /\b((?:TG|GG|SV|RC|H)?\d{1,3}[a-z]?)\s*\/\s*((?:TG|GG|SV|RC|H)?\d{2,3})\b/i;

const has = (text: string, re: RegExp) => (re.test(text) ? 1 : 0);

export function scoreGames(lines: PlacedLine[] | string[]): Record<Game, number> {
  const text = (lines as any[]).map((l) => (typeof l === 'string' ? l : l.t)).join('\n');
  const s: Record<Game, number> = { mtg: 0, pokemon: 0, onepiece: 0, riftbound: 0 };

  // One Piece
  s.onepiece += has(text, OP_CODE) * 6;
  s.onepiece += has(text, /\bDON\s?!!/i) * 3;
  s.onepiece += has(text, /\bCounter\b/) * 1;
  s.onepiece += has(text, /\bBandai\b|©\s?E\.?O\.?|Eiichiro Oda/i) * 3;
  s.onepiece += has(text, /\[(Activate|On Play|When Attacking|Blocker|Rush|Trigger|Main|On K\.?O\.?)/i) * 2;

  // Riftbound
  s.riftbound += has(text, RB_CODE) * 6;
  s.riftbound += has(text, /Riot\s?Games|League of Legends/i) * 4;
  s.riftbound += has(text, /\b(Battlefield|Champion Unit|Signature Spell|Rune)\b/) * 1;
  s.riftbound += has(text, /\[(Accelerate|Assault|Deflect|Ganking|Hidden|Legion|Shield|Tank|Vision|Deathknell)\]/i) * 2;

  // Pokémon
  s.pokemon += has(text, /\bHP\s?\d{2,3}\b|\b\d{2,3}\s?HP\b/) * 3;
  s.pokemon += has(text, /\bWeakness\b|\bResistance\b|\bRetreat\b/i) * 3;
  s.pokemon += has(text, /Pok[eé]mon|Nintendo|Creatures|GAME\s?FREAK/i) * 3;
  s.pokemon += has(text, /\b(BASIC|STAGE\s?[12]|Trainer|Supporter|Item|Pok[eé]mon Tool|Stadium|Energy)\b/i) * 1;
  s.pokemon += has(text, /\b(ex|EX|GX|V|VMAX|VSTAR)\b/) * 0.5;
  if (PKMN_NUM.test(text) && !RB_CODE.test(text)) s.pokemon += 2;

  // Magic
  s.mtg += has(text, /\b[A-Z0-9]{3,5}\s*[•·*.\-]\s*(EN|DE|FR|IT|ES|PT|JA|KO|RU|ZHS|ZHT)\b/) * 4;
  s.mtg += has(text, /Wizards of the Coast|Wizards/i) * 3;
  s.mtg += has(text, /\bIllus\.?\s/i) * 3;
  s.mtg += has(text, /\b(Creature|Instant|Sorcery|Enchantment|Artifact|Planeswalker|Legendary|Land)\b\s*(—|-)?/) * 1.5;

  return s;
}

/** Winner, or null when nothing is clear (e.g. only a title was read). */
export function detectGame(lines: PlacedLine[] | string[], fallback: Game | null = null): Game | null {
  const s = scoreGames(lines);
  const ranked = (Object.keys(s) as Game[]).sort((a, b) => s[b] - s[a]);
  const [a, b] = ranked;
  if (s[a] >= 3 && s[a] - s[b] >= 2) return a;
  return fallback;
}
