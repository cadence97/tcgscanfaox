import { ScannedCard } from '../types';
import { mapCard, scryGet as realGet } from '../services/scryfall';

/** swappable for tests */
let scryGet: (path: string) => Promise<any> = realGet;
export const __setFetcher = (f: (path: string) => Promise<any>) => (scryGet = f);
import { Clues, nameMatch, norm, setCodeVariants } from './parse';
import { matchName, namesReady } from './names';
import { artDistance } from '../../modules/scan-vision';
import { mtgPromoScore } from './details';

/** swappable for tests */
let artDist: (sig: number[], urls: string[]) => Promise<number[]> = artDistance;
export const __setArtDistance = (f: typeof artDist) => (artDist = f);

/**
 * Clues → exact printing.
 *   1. Set code + collector number (2015+ cards): one exact lookup, then check the
 *      name agrees with the title we read. This is the near-certain path.
 *   2. Otherwise, name: Scryfall fuzzy match on the title, then pick the printing
 *      that best fits the artist, © year and border colour we saw.
 * Everything is cached, so holding the same card in view costs no extra requests.
 */
export type Border = 'white' | 'black' | null;
export interface Match {
  card: ScannedCard;
  confidence: 'exact' | 'name';
  key: string; // print identity for de-duplication
  /** other printings that fit the clues about as well, for the art check */
  candidates?: any[];
}

/**
 * Every name a printing can show: its card name, the flavor name on Universes Beyond /
 * Secret Lair / Godzilla printings (Benedikta Harman is "Ishai, Ojutai Dragonspeaker"),
 * the printed foreign name, and each face of a double-faced card.
 */
export function namesOf(c: any): string[] {
  const out = [c.name, c.flavor_name, c.printed_name];
  for (const f of c.card_faces ?? []) out.push(f.name, f.flavor_name, f.printed_name);
  return out.filter(Boolean);
}
/** How well the title we read fits any name this printing shows. */
export const titleFits = (title: string, c: any) => Math.max(0, ...namesOf(c).map((n) => nameMatch(title, n)));

/** printed set sizes ("351/383" → 10E), loaded once */
let setSizes: Map<string, number> | null = null;
async function sizes(): Promise<Map<string, number>> {
  if (setSizes) return setSizes;
  const m = new Map<string, number>();
  try {
    const r = await scryGet('/sets');
    for (const x of r.data ?? []) m.set(String(x.code).toLowerCase(), x.printed_size ?? x.card_count);
  } catch {}
  return (setSizes = m);
}
export const __setSizes = (m: Map<string, number>) => (setSizes = m);

const printCache = new Map<string, any | null>(); // "set/num" → raw card | null
const nameCache = new Map<string, string | null>(); // ocr title → canonical name | null
const printsCache = new Map<string, any[]>(); // name → raw prints

async function bySetNumber(set: string, num: string, star = false): Promise<any | null> {
  if (star && !num.endsWith('★')) {
    const foil = await bySetNumber(set, `${num}★`);
    if (foil) return foil;
  }
  for (const code of setCodeVariants(set)) {
    const k = `${code}/${num}`;
    if (printCache.has(k)) {
      const v = printCache.get(k);
      if (v) return v;
      continue;
    }
    try {
      const c = await scryGet(`/cards/${code.toLowerCase()}/${encodeURIComponent(num)}`);
      printCache.set(k, c);
      return c;
    } catch {
      printCache.set(k, null);
    }
  }
  return null;
}

/** Card name from the OCR'd title: the on-phone list first (instant), Scryfall if it isn't loaded yet. */
export function quickName(title: string): string | null {
  if (!namesReady()) return null;
  const hit = matchName(title);
  return hit && hit.score >= 0.72 ? hit.name : null;
}

async function resolveName(title: string): Promise<string | null> {
  const k = title.toLowerCase();
  if (nameCache.has(k)) return nameCache.get(k)!;
  if (namesReady()) {
    const q = quickName(title);
    if (q) {
      nameCache.set(k, q);
      return q;
    }
    // not a card name on the phone: may be a flavor name (Universes Beyond, Secret Lair),
    // which only Scryfall knows. Fall through to ask it.
  }
  let name: string | null = null;
  try {
    const c = await scryGet(`/cards/named?fuzzy=${encodeURIComponent(title)}`);
    name = titleFits(title, c) >= 0.6 ? c.name : null;
    if (name) {
      nameCache.set(k, name);
      return name;
    }
  } catch {
    try {
      const ac = await scryGet(`/cards/autocomplete?q=${encodeURIComponent(title)}`);
      const best = (ac.data ?? [])[0];
      if (best && nameMatch(title, best) >= 0.75) name = best;
    } catch {}
  }
  // fuzzy can return a near-miss; insist on a reasonable resemblance
  if (name && nameMatch(title, name) < 0.6) name = null;
  if (!name && namesReady()) {
    nameCache.set(k, null);
    return null;
  }
  nameCache.set(k, name);
  return name;
}

async function printsOf(name: string): Promise<any[]> {
  if (printsCache.has(name)) return printsCache.get(name)!;
  const out: any[] = [];
  let url: string | null = `/cards/search?q=${encodeURIComponent(`!"${name}" game:paper`)}&unique=prints&order=released&dir=desc`;
  let pages = 0;
  while (url && pages < 3) {
    const r: any = await scryGet(url);
    out.push(...(r.data ?? []));
    url = r.has_more ? r.next_page : null;
    pages++;
  }
  printsCache.set(name, out);
  return out;
}

function score(c: any, clues: Clues, border: Border, sizeOf?: Map<string, number>) {
  let s = 0;
  const num = String(c.collector_number ?? '');
  // ★ by the number = the foil printing (Scryfall lists it separately, e.g. 10E 351★)
  if (clues.star && num.endsWith('★')) s += 4;
  if (clues.star && !num.endsWith('★') && !(c.finishes ?? []).includes('foil')) s -= 3;
  if (!clues.star && num.endsWith('★')) s -= 2;
  // "351/383": the set's printed size
  if (clues.total && sizeOf && sizeOf.get(String(c.set).toLowerCase()) === parseInt(clues.total, 10)) s += 4;
  if (clues.number && num.replace('★', '') === clues.number && !clues.set) s += 2;
  // the title printed matches this printing's flavor name (only that printing shows it)
  if (clues.title && c.flavor_name && nameMatch(clues.title, c.flavor_name) >= 0.8) s += 6;
  const year = parseInt(String(c.released_at ?? '').slice(0, 4), 10);
  if (clues.set && setCodeVariants(clues.set).includes(String(c.set).toUpperCase())) s += 6;
  if (clues.number && String(c.collector_number).toLowerCase() === clues.number) s += 4;
  if (clues.artist && c.artist && nameMatch(clues.artist, c.artist) >= 0.7) s += 3;
  if (clues.year && year === clues.year) s += 3;
  else if (clues.year && year && Math.abs(year - clues.year) <= 1) s += 1;
  if (border && c.border_color === border) s += 2;
  if (border && c.border_color && c.border_color !== border && (c.border_color === 'white' || c.border_color === 'black')) s -= 3;
  // the "SET • EN" footer only exists on 2015+ frames
  if (clues.modernFooter && c.frame && c.frame !== '2015' && c.frame !== 'future') s -= 2;
  if (!clues.modernFooter && clues.year && c.frame === '2015') s -= 2;
  // promos: only when a promo mark was seen (FNM / DCI / MAGIC watermark, stamps); otherwise a
  // little less likely than the regular printing. Oversized / digital never come out of a box.
  s += mtgPromoScore(c, clues.marks ?? []);
  if (c.oversized || c.digital) s -= 3;
  return s;
}

/** A non-English card: Scryfall can search printed (foreign) names too. */
async function foreign(title: string, lang: string | null | undefined): Promise<any | null> {
  const q = `${title}${lang && lang !== 'en' ? ` lang:${lang}` : ' -lang:en'}`;
  try {
    const r = await scryGet(`/cards/search?q=${encodeURIComponent(q)}&include_multilingual=true&unique=prints`);
    let best: any = null;
    let bestS = 0;
    for (const c of r.data ?? []) {
      const printed = c.printed_name ?? c.card_faces?.[0]?.printed_name ?? c.name;
      const sc = Math.max(nameMatch(title, printed), nameMatch(title, c.name));
      if (sc > bestS) {
        bestS = sc;
        best = c;
      }
    }
    return bestS >= 0.7 ? best : null;
  } catch {
    return null;
  }
}

export async function identify(clues: Clues, border: Border): Promise<Match | null> {
  // 1. exact printing from the footer
  if (clues.set && clues.number) {
    const c = await bySetNumber(clues.set, clues.number, clues.star);
    if (c && (!clues.title || titleFits(clues.title, c) >= 0.55 || (c.lang && c.lang !== 'en'))) {
      return { card: mapCard(c, onlyFoil(c)), confidence: 'exact', key: c.id };
    }
    // a foreign printing has the same set/number, in another language
    if (c && clues.lang && clues.lang !== 'en') {
      try {
        const f = await scryGet(`/cards/${String(c.set).toLowerCase()}/${encodeURIComponent(c.collector_number)}/${clues.lang}`);
        return { card: mapCard(f, onlyFoil(f)), confidence: 'exact', key: f.id };
      } catch {}
    }
  }
  if (!clues.title) return null;

  // 2. foreign card: the footer says so, or the title isn't an English card name
  const name = await resolveName(clues.title);
  if (!name || (clues.lang && clues.lang !== 'en')) {
    const f = await foreign(clues.title, clues.lang);
    if (f) return { card: mapCard(f, onlyFoil(f)), confidence: 'name', key: f.id };
    if (!name) return null;
  }

  // 3. by name, then choose the printing
  let prints: any[] = [];
  try {
    prints = await printsOf(name);
  } catch {}
  if (!prints.length) {
    try {
      const c = await scryGet(`/cards/named?exact=${encodeURIComponent(name)}`);
      return { card: mapCard(c, onlyFoil(c)), confidence: 'name', key: c.id };
    } catch {
      return null;
    }
  }
  const sizeOf = clues.total ? await sizes() : undefined;
  const scored = prints.map((p) => ({ p, s: score(p, clues, border, sizeOf) })).sort((a, b) => b.s - a.s);
  const best = scored[0];
  const second = scored[1]?.s ?? -99;
  // certain when the clues clearly single out one printing (e.g. artist + © year + border all agree)
  const exactish = best.s >= 7 && best.s - second >= 3;
  const candidates = exactish ? [] : scored.filter((x) => x.s >= best.s - 3).slice(0, 16).map((x) => x.p);
  return { card: mapCard(best.p, onlyFoil(best.p)), confidence: exactish ? 'exact' : 'name', key: best.p.id, candidates };
}

const artOf = (c: any): string | undefined => c.image_uris?.art_crop ?? c.card_faces?.[0]?.image_uris?.art_crop;

/**
 * Pick the printing whose artwork looks most like the card in the camera.
 * Returns the better printing, or null when the current pick already looks best
 * (or nothing is clearly closer).
 */
export async function refineByArt(m: Match, art: number[] | null | undefined): Promise<Match | null> {
  if (!art?.length || !m.candidates || m.candidates.length < 2) return null;
  const withArt = m.candidates.filter((c) => artOf(c));
  // reprints often share art: only distinct pictures need comparing
  const byUrl = new Map<string, any>();
  for (const c of withArt) {
    const u = artOf(c)!;
    if (!byUrl.has(u)) byUrl.set(u, c);
  }
  if (byUrl.size < 2) return null;
  const urls = [...byUrl.keys()];
  const d = await artDist(art, urls);
  let bi = -1;
  for (let i = 0; i < d.length; i++) if (d[i] < 9 && (bi < 0 || d[i] < d[bi])) bi = i;
  if (bi < 0 || d[bi] > 0.55) return null;
  // must be clearly closer than the art of the current pick
  const cur = urls.indexOf(m.card.artCrop ?? '');
  if (cur === bi) return null;
  if (cur >= 0 && d[cur] - d[bi] < 0.08) return null;
  const c = byUrl.get(urls[bi]);
  return { card: { ...mapCard(c, onlyFoil(c)), uid: m.card.uid, foil: m.card.foil, scannedAt: m.card.scannedAt }, confidence: 'name', key: c.id };
}

/** Same name? (for de-duplicating repeat reads while the card is still in view) */
export const sameName = (a: string, b: string) => norm(a) === norm(b);

/** Some printings only exist in foil; everything else starts as non-foil (tap to change). */
const onlyFoil = (c: any) => !(c.finishes ?? ['nonfoil']).includes('nonfoil');
