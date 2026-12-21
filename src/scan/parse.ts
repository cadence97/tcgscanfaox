/**
 * Turning raw OCR text into clues about a Magic card. Pure functions, no I/O,
 * so they're unit-tested in tools/test-parse.ts.
 *
 * What a card's printed text tells us:
 *  - Title (top-left): the card name. OCR adds noise like mana symbols read as "3" or "@".
 *  - Bottom-left on 2015+ frames: collector number, rarity and set code, e.g.
 *        "0114/0287 U"  or  "U 0114"      (number, rarity)
 *        "DSC • EN  ✎ Zack Stella"        (set, language, artist)
 *  - Older cards: "Illus. Kev Walker" and "™ & © 1995 Wizards of the Coast".
 */

export interface Clues {
  title: string | null;
  set: string | null;
  number: string | null;
  rarity: string | null;
  artist: string | null;
  year: number | null;
  modernFooter: boolean; // has the "SET • EN" line (2015+ frames)
  /** printed set size from "351/383" (old frames print no set code, but the size narrows it) */
  total?: string | null;
  /** a ★ by the collector number: the foil printing (8th Edition to Magic 2015 core sets, many promos) */
  star?: boolean;
  /** promo marks seen anywhere on the card (FNM / DCI / MAGIC watermark, stamps) */
  marks?: import('./details').PromoMark[];
  /** Scryfall language code from the footer ("SET • DE" → "de"), null if not printed */
  lang?: string | null;
}

const LANG_CODE: Record<string, string> = { EN: 'en', DE: 'de', FR: 'fr', IT: 'it', ES: 'es', SP: 'es', PT: 'pt', JA: 'ja', JP: 'ja', KO: 'ko', KR: 'ko', RU: 'ru', ZHS: 'zhs', ZHT: 'zht', CS: 'zhs', CT: 'zht', PH: 'ph' };

const LANGS = 'EN|DE|FR|IT|ES|SP|PT|JA|JP|KO|KR|RU|ZHS|ZHT|CS|CT|PH';

/** "Lightning Bolt 3@" → "Lightning Bolt". Keeps letters, spaces, apostrophes, commas, hyphens. */
export function cleanTitle(blocks: string[]): string | null {
  for (const block of blocks) {
    for (const raw of block.split('\n')) {
      const line = raw
        .replace(/[’`´]/g, "'")
        .replace(/[^A-Za-zÀ-ÿ' ,\-]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        // drop stray 1–2 letter fragments OCR leaves at the ends (often mana symbols)
        // leading icon noise: a lone letter (DFC/transform marker read as "O") or a lowercase scrap.
        // "A" is kept because real names start with it ("A Little Chat").
        .replace(/^(?:(?:[B-Zb-z]|[a-z]{2})\s)+(?=[A-Z])/, '')
        .replace(/(?:\s[A-Za-z]{1,2})+$/, (m) => (m.trim().length <= 2 && !/^(of|to|in|on|at|an|a)$/i.test(m.trim()) ? '' : m))
        .trim();
      const letters = line.replace(/[^A-Za-z]/g, '').length;
      if (letters >= 3 && /[A-Za-z]{2}/.test(line)) return line;
    }
  }
  return null;
}

/** Common OCR mix-ups in set codes. */
export function setCodeVariants(code: string): string[] {
  const c = code.toUpperCase();
  const swaps: [RegExp, string][] = [
    [/0/g, 'O'],
    [/O/g, '0'],
    [/1/g, 'I'],
    [/I/g, '1'],
    [/5/g, 'S'],
    [/8/g, 'B'],
  ];
  const out = new Set<string>([c]);
  swaps.forEach(([re, to]) => out.add(c.replace(re, to)));
  return [...out];
}

export function parseFooter(text: string): Pick<Clues, 'set' | 'number' | 'rarity' | 'artist' | 'year' | 'modernFooter' | 'lang' | 'total' | 'star'> {
  const t = text.replace(/[|]/g, 'I').replace(/\r/g, '');
  const up = t.toUpperCase();
  let set: string | null = null;
  let number: string | null = null;
  let rarity: string | null = null;

  // "DSC • EN" / "M19 · EN" / "MKM*EN" / "DSC - EN"
  // a separator is required, so names like STEPHEN don't read as set "STEPH" + "EN"
  const sl = up.match(new RegExp(`\\b([A-Z0-9]{3,5})(?:\\s*[•·*.,\\-–]\\s*|\\s+)(${LANGS})\\b`));
  if (sl && !/^\d+$/.test(sl[1])) set = sl[1];

  // "0114/0287 U" or "114/280 U"; foils of 2003–2014 core sets print "★351/383"
  const slash = up.match(/(★|☆|\*)?\s*\b(\d{1,4})\s*(★|☆)?\s*\/\s*(\d{1,4})\s*([CURMSTLPD])?\b/);
  let total: string | null = null;
  let star = false;
  // "U 0114" (2023+), rarity first
  const rFirst = up.match(/\b([CURMSTLPD])\s+(\d{1,4}[A-Z]?)\b/);
  // "0114 U"
  const rLast = up.match(/\b(\d{2,4}[A-Z]?)\s+([CURMSTLPD])\b/);
  if (slash) {
    number = slash[2];
    rarity = slash[5] ?? null;
    total = slash[4].replace(/^0+(?=\d)/, '');
    star = !!(slash[1] || slash[3]);
  } else if (rFirst) {
    rarity = rFirst[1];
    number = rFirst[2];
  } else if (rLast) {
    number = rLast[1];
    rarity = rLast[2];
  }
  if (number) number = number.replace(/^0+(?=\d)/, '').toLowerCase();

  // artist: "✎ Zack Stella" / "Illus. Kev Walker" / "Illus Kev Walker"
  let artist: string | null = null;
  const ill = t.match(/Illus(?:trated by)?\.?\s+([A-Z][A-Za-z.'\- ]{2,40})/i);
  const pen = t.match(/(?:✎|✏|➶|🖌)\s*([A-Z][A-Za-z.'\- ]{2,40})/);
  const afterLang = t.match(new RegExp(`\\b(?:${LANGS})\\b\\s*[^A-Za-z\\n]{0,3}\\s*([A-Z][A-Za-z.'\\-]+(?:\\s+[A-Z][A-Za-z.'\\-]+){0,3})`, 'i'));
  const a = (ill?.[1] ?? pen?.[1] ?? afterLang?.[1])?.split(/\s{2,}|™|©|\n/)[0].trim();
  if (a && a.replace(/[^A-Za-z]/g, '').length >= 4) artist = a.replace(/\s+/g, ' ');

  // "™ & © 2024 Wizards" / "© 1995 Wizards of the Coast"
  // "© 1993-2007 Wizards": the card was printed in the LAST year of the range
  const y = t.match(/(?:©|\(c\)|&)\s*((?:19|20)\d{2})(?:\s*[-–—]\s*((?:19|20)\d{2}))?/i) ?? t.match(/\b((?:199[3-9]|20[0-4]\d))\s*Wizards/i);
  const year = y ? parseInt(y[2] ?? y[1], 10) : null;
  if (!star && /★\s*\d/.test(t)) star = true;

  return { set, number, rarity, artist, year, modernFooter: !!sl, lang: sl ? LANG_CODE[sl[2]] ?? null : null, total, star };
}

export function cluesFrom(titleBlocks: string[], footerBlocks: string[]): Clues {
  return { title: cleanTitle(titleBlocks), ...parseFooter(footerBlocks.join('\n')) };
}

/** 0..1 similarity (Levenshtein ratio), case/punctuation-insensitive. */
export function similarity(a: string, b: string): number {
  const x = norm(a);
  const y = norm(b);
  if (!x.length && !y.length) return 1;
  const m = x.length;
  const n = y.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
    prev = cur;
  }
  return 1 - prev[n] / Math.max(m, n);
}

/** Best similarity against a card name, also trying each face of a double-faced card. */
export function nameMatch(ocrTitle: string, cardName: string): number {
  return Math.max(similarity(ocrTitle, cardName), ...cardName.split(' // ').map((f) => similarity(ocrTitle, f)));
}

export const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
