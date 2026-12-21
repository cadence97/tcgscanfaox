import { getJson, num } from './http';
import type { Candidate, Finish, PlacedLine } from './types';
import { OP_CODE } from './detect';

/**
 * One Piece: every card prints its code (e.g. "OP05-119") bottom-right, next to the
 * rarity (C, UC, R, SR, SEC, L, SP, P, TR). The code alone gives the card, but NOT the
 * printing: OP05-119 Luffy exists as the base SEC, Alternate Art, Manga, Wanted Poster,
 * SP, SP Gold and reprints, from about $20 to $13,000. Those differ only in artwork,
 * so the artwork check (src/games/identify.ts) picks the printing.
 *
 * Data and TCGplayer prices: optcgapi.com (free, no key).
 *   /api/sets/card/{code}/    booster sets (OP, EB, PRB)
 *   /api/decks/card/{code}/   starter decks (ST)
 *   /api/promos/card/{code}/  promos (P-xxx)
 */
export interface OnePieceClues {
  code: string | null; // "OP05-119", "ST10-006", "P-043"
  rarity: string | null;
  name: string | null;
}

const RARITY = /\b(SEC|SR|UC|SP|TR|L|R|C|P)\b/;

export function parseOnePiece(lines: PlacedLine[]): OnePieceClues {
  // bottom half first: that's where the code is; the rest of the card for a fallback
  const ordered = [...lines].sort((a, b) => b.v - a.v);
  let code: string | null = null;
  let rarity: string | null = null;
  for (const l of ordered) {
    const m = l.t.toUpperCase().replace(/[O](?=\d)/g, '0').match(OP_CODE);
    if (m) {
      code = m[4] ? `P-${m[4]}` : `${m[1]}${m[2]}-${m[3]}`;
      const r = l.t.toUpperCase().replace(m[0], ' ').match(RARITY);
      if (r) rarity = r[1];
      break;
    }
  }
  if (code && !rarity) {
    const near = ordered.filter((l) => l.v > 0.85).map((l) => l.t.toUpperCase()).join(' ');
    const r = near.replace(code, ' ').match(RARITY);
    if (r) rarity = r[1];
  }
  // name: the biggest line in the lower third, centred (above the type line)
  const nm = lines
    .filter((l) => l.v > 0.72 && l.v < 0.95 && l.u > 0.15 && l.u < 0.85 && /[A-Za-z]{3}/.test(l.t) && !OP_CODE.test(l.t))
    .sort((a, b) => b.rh - a.rh)[0];
  return { code, rarity, name: nm ? nm.t.replace(/[^A-Za-z.' \-]/g, ' ').replace(/\s+/g, ' ').trim() : null };
}

/** "(Parallel)", "(Alternate Art) (Manga)", "(SP) (Gold)", "(Wanted Poster)", "(Reprint)" */
export function opVariant(cardName: string): string | undefined {
  const tags = [...cardName.matchAll(/\(([^)]+)\)/g)].map((m) => m[1]).filter((t) => !/^\d{3}$|^[A-Z]{1,3}\d{2}-\d{3}$/.test(t));
  return tags.length ? tags.join(' · ') : undefined;
}

export const opBaseName = (n: string) => n.replace(/\s*\([^)]*\)/g, '').trim();

const API = 'https://optcgapi.com/api';

export function optcgToCandidate(c: any): Candidate {
  const variant = opVariant(c.card_name ?? '');
  // L / R / SR / SEC and every parallel are foil; C / UC base prints are not
  const shiny = !!variant || /^(L|R|SR|SEC|SP|TR)$/.test(String(c.rarity));
  const finish: Finish = shiny ? 'foil' : 'normal';
  return {
    id: c.card_image_id ?? c.card_set_id,
    name: opBaseName(c.card_name ?? ''),
    setCode: String(c.set_id ?? c.card_set_id?.split('-')[0] ?? ''),
    setName: c.set_name ?? '',
    number: c.card_set_id ?? '',
    rarity: String(c.rarity ?? ''),
    variant,
    image: c.card_image,
    imageLarge: c.card_image,
    finishes: [finish],
    usd: { [finish]: num(c.market_price) ?? num(c.inventory_price) },
    typeLine: [c.card_type, c.card_color, c.sub_types].filter(Boolean).join(' · '),
    text: c.card_text,
  };
}

export async function onePieceCandidates(cl: OnePieceClues): Promise<Candidate[]> {
  if (!cl.code) return [];
  const kinds = cl.code.startsWith('ST') ? ['decks', 'sets', 'promos'] : cl.code.startsWith('P-') ? ['promos', 'sets'] : ['sets', 'decks', 'promos'];
  for (const k of kinds) {
    const r = await getJson(`${API}/${k}/card/${encodeURIComponent(cl.code)}/`).catch(() => null);
    if (Array.isArray(r) && r.length) {
      // base print first, then cheapest-first so an unsure match never over-values
      return r
        .map(optcgToCandidate)
        .sort((a, b) => (a.variant ? 1 : 0) - (b.variant ? 1 : 0) || (a.usd.foil ?? a.usd.normal ?? 0) - (b.usd.foil ?? b.usd.normal ?? 0));
    }
  }
  return [];
}
