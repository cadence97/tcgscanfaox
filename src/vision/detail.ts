import type { ScannedCard } from '../types';
import type { PlacedLine } from '../games/types';
import { detailDistance } from '../../modules/scan-vision';
import { detectLanguage, LangGuess, mtgPromoScore, PromoMark, promoMarks } from '../scan/details';
import { parseFooter } from '../scan/parse';
import { inLanguage } from '../services/language';
import { withPrice } from '../store';

/**
 * Second pass on a card that's still in view: the details that tell printings apart.
 *
 * The first answer comes fast (picture + quick text). Then one "detail look" (sharper text
 * from the straightened card, Asian-language readers, close-up region prints) re-scores the
 * card and its close matches on:
 *   - promo marks: FNM / DCI / "MAGIC" watermarks, stamps, black star numbers (strongest)
 *   - the footer: set code, collector number, ★ (Magic), read sharply this time
 *   - close-ups: title bar, lower art, text box, footer, compared with each printing's image
 *     (tested: right printing 87% of the time among near-identical printings, vs 69%)
 *   - language: footer code, words, or script → that language's printing and price
 * The card is swapped if another printing wins clearly; if it's close, the card keeps the
 * "check" flag and the close matches stay on it for the picker.
 */
export interface Refined {
  card: ScannedCard;
  changed: boolean;
  marks: PromoMark[];
  lang: LangGuess;
}

const asRaw = (c: ScannedCard) => ({ watermark: c.watermark, promo_types: c.promoTypes ?? [], set_type: c.setType, promo: false });

/** Promo fit for Pokémon / One Piece / Riftbound printings (names, rarities and sets say "promo"). */
export function otherPromoScore(c: ScannedCard, marks: PromoMark[]): number {
  const promoish = /promo|black star|prerelease|staff|championship|winner|judge|event|store/i.test([c.variant, c.rarityText, c.setName, c.setCode].filter(Boolean).join(' '));
  const seen = marks.length > 0;
  if (seen && promoish) return 5;
  if (seen && !promoish) return -3;
  if (!seen && promoish) return -0.5;
  return 0;
}

export function footerScore(c: ScannedCard, lines: PlacedLine[]): number {
  if ((c.game ?? 'mtg') !== 'mtg') {
    const all = lines.map((l) => l.t.toUpperCase()).join(' ');
    return c.collectorNumber && all.includes(c.collectorNumber.toUpperCase()) ? 3 : 0;
  }
  const f = parseFooter(lines.filter((l) => l.v > 0.82).map((l) => l.t).join('\n'));
  let s = 0;
  const num = String(c.collectorNumber ?? '');
  if (f.set && f.set === c.setCode) s += 6;
  if (f.number && num.replace('★', '') === f.number) s += 3;
  if (f.star && num.endsWith('★')) s += 4;
  if (f.star === false && num.endsWith('★') && f.number) s -= 2;
  if (f.year && c.year && Math.abs(c.year - f.year) <= 1) s += 2;
  return s;
}

/** How much a close-up difference counts against a printing's mark/footer score. */
export const DETAIL_WEIGHT = 20;
/** A winner must lead by this much to drop the "check" flag. */
export const CLEAR_MARGIN = 3;

export async function refineWithDetail(card: ScannedCard, lines: PlacedLine[], regions: number[] | null | undefined, cjk: string[] = []): Promise<Refined> {
  const game = card.game ?? 'mtg';
  const marks = promoMarks(lines, game);
  const lang = detectLanguage(lines, game, cjk);

  const seen = new Set<string>();
  const cands = [card, ...(card.alternatives ?? [])].filter((c) => !seen.has(c.id) && seen.add(c.id)).slice(0, 8);
  let next: ScannedCard = card;
  let needsCheck = card.needsCheck;
  let rest: ScannedCard[] = card.alternatives ?? [];

  if (cands.length > 1) {
    const urls = cands.map((c) => c.imageLarge ?? c.image ?? '');
    const d = regions?.length ? await detailDistance(regions, urls) : urls.map(() => 9);
    const scored = cands
      .map((c, i) => {
        const promo = game === 'mtg' ? mtgPromoScore(asRaw(c), marks) : otherPromoScore(c, marks);
        const close = d[i] < 9 ? -DETAIL_WEIGHT * d[i] : -DETAIL_WEIGHT * 0.6;
        return { c, s: promo + footerScore(c, lines) + close, d: d[i] };
      })
      .sort((a, b) => b.s - a.s);
    const [a, b] = scored;
    const keepUser = { uid: card.uid, scannedAt: card.scannedAt, condition: card.condition, single: card.single };
    // a finish the user or the foil detector already set carries over when the printing has it
    const finish = card.finishLocked || card.finishConfidence ? { finish: card.finish, foil: card.foil, finishLocked: card.finishLocked, finishConfidence: card.finishConfidence } : {};
    next = a.c.id === card.id ? card : withPrice({ ...a.c, ...keepUser, ...(a.c.finishes?.includes(card.finish as any) || (game === 'mtg' && 'foil' in finish) ? finish : {}) });
    needsCheck = !b || a.s - b.s < CLEAR_MARGIN;
    rest = scored.slice(1, 6).map((x) => x.c);
  }

  next = { ...next, marks: marks.length ? marks : undefined, needsCheck, alternatives: needsCheck ? rest : rest.slice(0, 3) };
  if (lang.lang && lang.lang !== (next.lang ?? 'en')) next = await inLanguage(next, lang.lang);
  const changed = next.id !== card.id || next.lang !== card.lang || next.needsCheck !== card.needsCheck || (next.marks ?? []).join() !== (card.marks ?? []).join();
  return { card: next, changed, marks, lang };
}
