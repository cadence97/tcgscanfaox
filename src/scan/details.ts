import type { Game, PlacedLine } from '../games/types';

/**
 * The small details that tell printings apart, read from every line of text on the card.
 *
 * 1. PROMO MARKS. Promos usually share their art with a regular printing; what differs is a
 *    mark: a watermark in the text box (the FNM logo, the DCI logo, the word "MAGIC" on
 *    10th Edition promos), a stamp ("Prerelease", a date, "Judge", "Game Day", a store
 *    stamp), or a promo collector number (Pokémon black star "SWSH050", One Piece "P-043").
 *    Each mark maps to what the databases record: Scryfall `watermark` / `promo_types`,
 *    TCGdex / OPTCG / Riftcodex promo sets and names.
 *
 * 2. LANGUAGE. Modern Magic prints it in the footer ("SET • DE"). Everything else is read
 *    from the words themselves (type lines and rules words per language), or from the
 *    script when the Japanese / Chinese / Korean readers ran (kana → ja, Hangul → ko,
 *    Han only → zh).
 *
 * Pure functions: tested in tools/test-details.ts.
 */
export type PromoMark =
  | 'fnm'
  | 'dci'
  | 'mtg-watermark'
  | 'arena'
  | 'prerelease'
  | 'datestamp'
  | 'judge'
  | 'gameday'
  | 'wpn'
  | 'storechampionship'
  | 'league'
  | 'buyabox'
  | 'release'
  | 'playerrewards'
  | 'promo'
  | 'staff'
  | 'pokemoncenter'
  | 'championship'
  | 'winner'
  | 'blackstar';

const text = (lines: (PlacedLine | string)[]) => lines.map((l) => (typeof l === 'string' ? l : l.t));
const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();

/** Words / stamps → promo marks. Lines are matched loosely: OCR splits and mangles stamps. */
const MARKS: [PromoMark, RegExp][] = [
  ['fnm', /\bF\s?N\s?M\b|FRIDAY\s*NIGHT\s*MAGIC/],
  ['dci', /\bD\s?C\s?I\b/],
  ['arena', /\bARENA\b/],
  ['prerelease', /PRE[\s-]?RELEASE/],
  ['judge', /\bJUDGE\b/],
  ['gameday', /GAME\s?DAY/],
  ['wpn', /\bWPN\b|WIZARDS\s*PLAY\s*NETWORK/],
  ['storechampionship', /STORE\s*CHAMPION/],
  ['league', /\bLEAGUE\b/],
  ['buyabox', /BUY[\s-]?A[\s-]?BOX/],
  ['release', /\bLAUNCH\b|RELEASE\s*EVENT/],
  ['playerrewards', /PLAYER\s*REWARDS/],
  ['staff', /\bSTAFF\b/],
  ['pokemoncenter', /POKEMON\s*CENTER/],
  ['championship', /CHAMPIONSHIP|\bREGIONALS?\b|\bWORLDS\b/],
  ['winner', /\bWINNER\b|\bFINALIST\b|\bTOP\s?(8|4|16)\b/],
  ['promo', /\bPROMO\b/],
];

export function promoMarks(lines: (PlacedLine | string)[], game: Game | null = null): PromoMark[] {
  const out = new Set<PromoMark>();
  const all = text(lines).map(fold);
  const joined = all.join('\n');
  for (const [mark, re] of MARKS) if (re.test(joined)) out.add(mark);

  // "MAGIC" printed across the text box (the `mtg` watermark: 10th Edition / Gateway promos).
  // A line that is just the word, inside the lower half of the card.
  for (const l of lines) {
    const t = fold(typeof l === 'string' ? l : l.t).replace(/[^A-Z]/g, '');
    const v = typeof l === 'string' ? 0.7 : l.v;
    if (/^M?AGIC$|^MAGI$|^MAGIC$/.test(t) && t.length >= 4 && v > 0.5 && v < 0.92) out.add('mtg-watermark');
  }
  // a date stamp (prerelease / launch promos print the year, often gold, across the art)
  for (const l of lines) {
    if (typeof l === 'string') continue;
    if (/^\s*(19|20)\d{2}\s*$/.test(l.t) && l.v > 0.08 && l.v < 0.6) out.add('datestamp');
  }
  // Pokémon black star promo numbers: SWSH050, SVP 050, SM60, XY120, BW45, DP01, HGSS20
  if (game === 'pokemon' && /\b(SWSH|SVP|SM|XY|BW|DP|HGSS|NP|POP)\s?(EN)?\s?\d{2,3}\b/.test(joined) && !/\d+\s*\/\s*\d+/.test(joined)) out.add('blackstar');
  // the copyright line mentions Wizards on every card: don't let "DCI" inside words fool us
  return [...out];
}

/** What Scryfall records for each mark. */
export const MTG_MARK: Partial<Record<PromoMark, { watermark?: string[]; promo?: string[] }>> = {
  fnm: { watermark: ['fnm'], promo: ['fnm'] },
  dci: { watermark: ['dci'], promo: ['tourney'] },
  'mtg-watermark': { watermark: ['mtg'] },
  arena: { watermark: ['arena'], promo: ['arenaleague'] },
  prerelease: { promo: ['prerelease'] },
  datestamp: { promo: ['datestamped', 'prerelease', 'release'] },
  judge: { promo: ['judgegift'] },
  gameday: { promo: ['gameday'] },
  wpn: { promo: ['wizardsplaynetwork'] },
  storechampionship: { promo: ['storechampionship'] },
  league: { promo: ['league'] },
  buyabox: { promo: ['buyabox'] },
  release: { promo: ['release'] },
  playerrewards: { promo: ['playerrewards'] },
  promo: { promo: ['promopack', 'stamped', 'instore'] },
};

/** Scryfall promo types that are just booster variants, not promos you'd be handed. */
const NOT_A_PROMO = new Set(['boosterfun', 'textured', 'galaxyfoil', 'surgefoil', 'serialized', 'confettifoil', 'halofoil', 'rainbowfoil', 'raisedfoil', 'neonink', 'oilslick', 'stepandcompleat', 'gilded', 'embossed', 'ripplefoil', 'fracturefoil', 'doublerainbow', 'silverfoil', 'invisibleink', 'portrait', 'poster', 'scroll', 'concept', 'upsidedown', 'dossier', 'vault']);

export const isMtgPromo = (c: any) => {
  const pt: string[] = c.promo_types ?? [];
  return c.set_type === 'promo' || ['fnm', 'dci', 'mtg', 'arena'].includes(c.watermark) || pt.some((t) => !NOT_A_PROMO.has(t));
};

/**
 * How well a Scryfall printing fits the promo marks seen. A mark that the printing has is
 * strong evidence (+6 each); marks seen on a regular printing count against it; a promo with
 * no mark seen is only slightly less likely (the mark may be faint or under glare).
 */
export function mtgPromoScore(c: any, marks: PromoMark[]): number {
  const pt: string[] = c.promo_types ?? [];
  const wm: string | undefined = c.watermark;
  let s = 0;
  let hit = false;
  for (const m of marks) {
    const want = MTG_MARK[m];
    if (!want) continue;
    if ((want.watermark && wm && want.watermark.includes(wm)) || (want.promo && want.promo.some((p) => pt.includes(p)))) {
      s += 6;
      hit = true;
    }
  }
  const promo = isMtgPromo(c);
  const strong = marks.filter((m) => MTG_MARK[m]).length;
  if (strong && !promo) s -= 3;
  if (strong && promo && !hit) s -= 1;
  if (!strong && promo) s -= 1;
  return s;
}

// ------------------------------------------------------------------ language
export type Lang = 'en' | 'de' | 'fr' | 'it' | 'es' | 'pt' | 'ja' | 'ko' | 'zhs' | 'zht' | 'ru';

export const LANG_NAME: Record<Lang, string> = {
  en: 'English',
  de: 'German',
  fr: 'French',
  it: 'Italian',
  es: 'Spanish',
  pt: 'Portuguese',
  ja: 'Japanese',
  ko: 'Korean',
  zhs: 'Chinese (S)',
  zht: 'Chinese (T)',
  ru: 'Russian',
};

/** Words that only appear in one language's cards (accents folded, whole words). */
const WORDS: Record<'mtg' | 'pokemon' | 'other', Partial<Record<Lang, string[]>>> = {
  mtg: {
    en: ['CREATURE', 'INSTANT', 'SORCERY', 'ENCHANTMENT', 'ARTIFACT', 'FLYING', 'PLAYER', 'OPPONENT', 'WHEN', 'TARGET', 'DAMAGE', 'DRAW', 'UNTIL', 'TURN', 'TAP', 'ADD', 'YOUR'],
    de: ['KREATUR', 'SPONTANZAUBER', 'HEXEREI', 'VERZAUBERUNG', 'ARTEFAKT', 'FLIEGEND', 'SPIELER', 'GEGNER', 'WENN', 'SCHADEN', 'KARTE', 'ZUG', 'DEINEM', 'TAPPE', 'ERHALTE', 'LEGENDARE'],
    fr: ['EPHEMERE', 'RITUEL', 'ENCHANTEMENT', 'ARTEFACT', 'TERRAIN', 'VOL', 'JOUEUR', 'ADVERSAIRE', 'LORSQUE', 'QUAND', 'BLESSURES', 'CARTE', 'TOUR', 'VOTRE', 'CIBLE', 'JUSQU'],
    it: ['CREATURA', 'ISTANTANEO', 'STREGONERIA', 'INCANTESIMO', 'ARTEFATTO', 'TERRA', 'VOLARE', 'GIOCATORE', 'AVVERSARIO', 'QUANDO', 'DANNI', 'CARTA', 'TURNO', 'BERSAGLIO', 'TUA'],
    es: ['CRIATURA', 'INSTANTANEO', 'CONJURO', 'ENCANTAMIENTO', 'ARTEFACTO', 'TIERRA', 'VUELA', 'JUGADOR', 'OPONENTE', 'CUANDO', 'DANO', 'CARTA', 'TURNO', 'OBJETIVO', 'HASTA'],
    pt: ['CRIATURA', 'INSTANTANEA', 'FEITICO', 'ENCANTAMENTO', 'ARTEFATO', 'TERRENO', 'VOAR', 'JOGADOR', 'OPONENTE', 'QUANDO', 'DANO', 'CARTA', 'TURNO', 'ALVO', 'ATE'],
  },
  pokemon: {
    en: ['WEAKNESS', 'RESISTANCE', 'RETREAT', 'BASIC', 'STAGE', 'EVOLVES', 'ATTACH', 'DAMAGE', 'OPPONENT', 'TRAINER', 'ENERGY'],
    fr: ['FAIBLESSE', 'RESISTANCE', 'RETRAITE', 'BASE', 'NIVEAU', 'EVOLUE', 'ATTACHEZ', 'DEGATS', 'ADVERSAIRE', 'DRESSEUR', 'ENERGIE'],
    de: ['SCHWACHE', 'RESISTENZ', 'RUCKZUG', 'BASIS', 'PHASE', 'ENTWICKELT', 'LEGE', 'SCHADEN', 'GEGNER', 'TRAINER', 'ENERGIE'],
    it: ['DEBOLEZZA', 'RESISTENZA', 'RITIRATA', 'BASE', 'FASE', 'EVOLVE', 'ASSEGNA', 'DANNI', 'AVVERSARIO', 'ALLENATORE', 'ENERGIA'],
    es: ['DEBILIDAD', 'RESISTENCIA', 'RETIRADA', 'BASICO', 'FASE', 'EVOLUCIONA', 'UNE', 'DANO', 'RIVAL', 'ENTRENADOR', 'ENERGIA'],
    pt: ['FRAQUEZA', 'RESISTENCIA', 'RECUO', 'BASICO', 'ESTAGIO', 'EVOLUI', 'LIGUE', 'DANO', 'OPONENTE', 'TREINADOR', 'ENERGIA'],
  },
  other: {
    en: ['YOUR', 'OPPONENT', 'CHARACTER', 'DRAW', 'WHEN', 'TURN', 'CARD', 'PLAY', 'ATTACK', 'UNIT', 'GAIN'],
    fr: ['VOTRE', 'ADVERSAIRE', 'PERSONNAGE', 'PIOCHEZ', 'LORSQUE', 'TOUR', 'CARTE', 'JOUEZ', 'ATTAQUE', 'UNITE'],
    de: ['DEIN', 'GEGNER', 'CHARAKTER', 'ZIEHE', 'WENN', 'ZUG', 'KARTE', 'SPIELE', 'ANGRIFF', 'EINHEIT'],
    it: ['TUO', 'AVVERSARIO', 'PERSONAGGIO', 'PESCA', 'QUANDO', 'TURNO', 'CARTA', 'GIOCA', 'ATTACCO', 'UNITA'],
    es: ['TU', 'RIVAL', 'PERSONAJE', 'ROBA', 'CUANDO', 'TURNO', 'CARTA', 'JUEGA', 'ATAQUE', 'UNIDAD'],
  },
};

const LANG_CODE: Record<string, Lang> = { EN: 'en', DE: 'de', FR: 'fr', IT: 'it', ES: 'es', SP: 'es', PT: 'pt', JA: 'ja', JP: 'ja', KO: 'ko', KR: 'ko', RU: 'ru', ZHS: 'zhs', ZHT: 'zht', CS: 'zhs', CT: 'zht' };

export interface LangGuess {
  lang: Lang | null;
  from: 'footer' | 'script' | 'words' | null;
  confidence: number;
}

/** Script of text read by the Japanese / Chinese / Korean readers. */
export function scriptLang(cjk: string[]): Lang | null {
  const s = cjk.join('');
  const kana = (s.match(/[\u3040-\u30ff]/g) ?? []).length;
  const hangul = (s.match(/[\uac00-\ud7af\u1100-\u11ff]/g) ?? []).length;
  const han = (s.match(/[\u4e00-\u9fff]/g) ?? []).length;
  const cyr = (s.match(/[\u0400-\u04ff]/g) ?? []).length;
  if (hangul >= 4 && hangul >= kana) return 'ko';
  if (kana >= 3) return 'ja';
  if (han >= 6) return /[\u9ad4\u767c\u8aaa\u6230\u9ede\u50b7\u5c0d]/.test(s) ? 'zht' : 'zhs';
  if (cyr >= 8) return 'ru';
  return null;
}

export function detectLanguage(lines: (PlacedLine | string)[], game: Game | null, cjk: string[] = []): LangGuess {
  const all = text(lines);
  // 1. Magic's modern footer
  if (game === 'mtg' || game === null) {
    const m = fold(all.join('\n')).match(/\b[A-Z0-9]{3,5}\s*[•·*.\-]\s*(EN|DE|FR|IT|ES|SP|PT|JA|JP|KO|KR|RU|ZHS|ZHT|CS|CT)\b/);
    if (m) return { lang: LANG_CODE[m[1]], from: 'footer', confidence: 0.95 };
  }
  // 2. Asian scripts, when the extra readers saw them
  const sl = scriptLang(cjk);
  if (sl) return { lang: sl, from: 'script', confidence: 0.9 };
  // 3. words
  const bag = new Set(fold(all.join(' ')).split(/[^A-Z]+/).filter((w) => w.length >= 2));
  const dict = WORDS[game === 'mtg' ? 'mtg' : game === 'pokemon' ? 'pokemon' : 'other'];
  const scores = (Object.keys(dict) as Lang[]).map((l) => ({ l, n: dict[l]!.filter((w) => bag.has(w)).length })).sort((a, b) => b.n - a.n);
  const [a, b] = scores;
  if (a && a.n >= 2 && a.n - (b?.n ?? 0) >= 2) return { lang: a.l, from: 'words', confidence: Math.min(0.9, 0.5 + 0.1 * (a.n - (b?.n ?? 0))) };
  // the Latin reader saw almost nothing on a card it could see: likely an Asian-language card
  return { lang: null, from: null, confidence: 0 };
}
