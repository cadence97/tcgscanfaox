import { getJson } from './http';
import type { Candidate, Finish, PlacedLine } from './types';
import { RB_CODE, RB_SETS } from './detect';

/**
 * Riftbound: the bottom of the card prints set + number, e.g. "OGN • 257/298".
 * A star or letter after the number marks a special printing ("229* / 219" signature,
 * "257a" alternate art); a number above the set size is overnumbered (showcase).
 *
 * Data: Riftcodex (free, no key). Each card carries its TCGplayer id, which the
 * TCGCSV price feed (server/build-tcg-prices.mjs) is keyed by.
 */
export interface RiftboundClues {
  set: string | null;
  number: string | null; // "257", "257a", "229*"
  total: string | null;
  name: string | null;
}

const ANY_CODE = /\b([A-Z]{3})\s*[•·*.,\-–]?\s*(\d{1,3})([a-z*]?)\s*\/\s*(\d{2,3})\b/i;

export function parseRiftbound(lines: PlacedLine[]): RiftboundClues {
  const ordered = [...lines].sort((a, b) => b.v - a.v);
  for (const l of ordered) {
    const t = l.t.replace(/[|]/g, 'I');
    const m = t.match(RB_CODE) ?? (l.v > 0.85 ? t.match(ANY_CODE) : null);
    if (m) {
      const name = lines
        .filter((x) => x.v > 0.45 && x.v < 0.7 && /[A-Za-z]{3}/.test(x.t))
        .sort((a, b) => b.rh - a.rh)[0];
      return {
        set: m[1].toUpperCase(),
        number: `${parseInt(m[2], 10)}${(m[3] ?? '').toLowerCase()}`,
        total: m[4],
        name: name ? name.t.trim() : null,
      };
    }
  }
  return { set: null, number: null, total: null, name: null };
}

const API = 'https://api.riftcodex.com';

export function riftcodexToCandidate(c: any): Candidate {
  const md = c.metadata ?? {};
  const tags: string[] = [];
  if (md.alternate_art) tags.push('Alternate Art');
  if (md.overnumbered) tags.push('Overnumbered');
  if (md.signature) tags.push('Signature');
  const rarity = String(c.classification?.rarity ?? '');
  if (/showcase/i.test(rarity) && !tags.length) tags.push('Showcase');
  // Rare, Epic, Showcase and every special printing are foil; commons/uncommons come both ways
  const foilOnly = tags.length > 0 || /rare|epic|showcase/i.test(rarity);
  const finishes: Finish[] = foilOnly ? ['foil'] : ['normal', 'foil'];
  return {
    id: c.id,
    name: String(c.name ?? '').replace(/\s*\((Signature|Alternate Art|Overnumbered)\)\s*/gi, ' ').trim(),
    setCode: String(c.set?.set_id ?? '').toUpperCase(),
    setName: c.set?.label ?? '',
    number: String(c.collector_number ?? ''),
    rarity,
    variant: tags.length ? tags.join(' · ') : undefined,
    image: c.media?.image_url,
    imageLarge: c.media?.image_url,
    finishes,
    usd: {}, // from the TCGCSV feed by tcgplayerId
    tcgplayerId: c.tcgplayer_id ? parseInt(c.tcgplayer_id, 10) : undefined,
    artist: c.media?.artist,
    typeLine: [c.classification?.type, c.classification?.domain].flat().filter(Boolean).join(' · '),
    text: c.text?.plain,
  };
}

export async function riftboundCandidates(cl: RiftboundClues): Promise<Candidate[]> {
  if (!cl.set || !cl.number) {
    if (!cl.name) return [];
    const r = await getJson(`${API}/cards/name?fuzzy=${encodeURIComponent(cl.name)}`).catch(() => null);
    return (r?.items ?? []).slice(0, 12).map(riftcodexToCandidate);
  }
  const base = cl.number.replace(/[a-z*]$/, '');
  const r = await getJson(`${API}/cards/riftbound/${cl.set.toLowerCase()}-${base}`).catch(() => null);
  const items: any[] = Array.isArray(r) ? r : r?.items ?? (r ? [r] : []);
  const same = items.filter((c) => String(c.collector_number ?? '').replace(/[a-z*]$/i, '') === base);
  // the exact printed suffix wins, then plain base print, then the rest
  const want = cl.number.toLowerCase();
  return (same.length ? same : items)
    .map((c) => ({ c, s: String(c.riftbound_id ?? '').toLowerCase().includes(`-${want}-`) ? 2 : /[a-z*]/i.test(String(c.collector_number ?? '').slice(-1)) ? 0 : 1 }))
    .sort((a, b) => b.s - a.s)
    .map((x) => riftcodexToCandidate(x.c));
}

export const isRiftSet = (code: string) => RB_SETS.includes(code.toUpperCase());
