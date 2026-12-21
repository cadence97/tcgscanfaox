import type { VisionLine } from '../../modules/scan-vision';

/**
 * Where text sits on the card. Every line from the text reader comes with its box,
 * so instead of cropping fixed strips we place each line on the card itself:
 * u runs left→right (0..1), v runs top→bottom (0..1), following the card's tilt.
 *
 * Quad order: tl.x, tl.y, tr.x, tr.y, br.x, br.y, bl.x, bl.y (viewfinder pixels).
 */
export type Quad = number[];

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const rectQuad = (r: Rect): Quad => [r.x, r.y, r.x + r.w, r.y, r.x + r.w, r.y + r.h, r.x, r.y + r.h];

export function cardCoords(q: Quad, px: number, py: number) {
  const ex = q[2] - q[0];
  const ey = q[3] - q[1];
  const fx = q[6] - q[0];
  const fy = q[7] - q[1];
  const dx = px - q[0];
  const dy = py - q[1];
  // solve p = tl + u·e + v·f (exact for parallelograms, close enough for a card held flat)
  const det = ex * fy - ey * fx;
  if (Math.abs(det) < 1e-6) return { u: -1, v: -1 };
  return { u: (dx * fy - dy * fx) / det, v: (ex * dy - ey * dx) / det };
}

export const quadSize = (q: Quad) => ({
  w: (Math.hypot(q[2] - q[0], q[3] - q[1]) + Math.hypot(q[4] - q[6], q[5] - q[7])) / 2,
  h: (Math.hypot(q[6] - q[0], q[7] - q[1]) + Math.hypot(q[4] - q[2], q[5] - q[3])) / 2,
});

const letters = (s: string) => (s.match(/[A-Za-z]/g) ?? []).length;
const centre = (l: VisionLine) => ({ x: l.x + l.w / 2, y: l.y + l.h / 2 });

/**
 * Does the text agree with this outline? Real card text all sits inside the card,
 * and something readable sits along the top. An outline that has latched onto the
 * art box (or a table edge) leaves text outside it, and gets rejected.
 */
export function textFits(lines: VisionLine[], q: Quad): boolean {
  const words = lines.filter((l) => letters(l.t) >= 3);
  if (!words.length) return true; // nothing to contradict it: trust the edges
  let inside = 0;
  let top = false;
  for (const l of words) {
    const c = centre(l);
    const { u, v } = cardCoords(q, c.x, c.y);
    if (u > -0.06 && u < 1.06 && v > -0.06 && v < 1.06) inside++;
    if (v > -0.06 && v < 0.2 && u < 0.6) top = true;
  }
  return inside / words.length >= 0.75 && (top || words.length < 3);
}

export interface Regions {
  /** best title candidate first */
  title: string[];
  /** collector number / set / artist lines, top to bottom */
  footer: string[];
  /** everything inside the card, reading order */
  all: string[];
  /** every line with its place on the card (u, v 0..1), for the non-Magic readers */
  placed: { t: string; u: number; v: number; rh: number }[];
}

export function readRegions(lines: VisionLine[], q: Quad): Regions {
  const size = quadSize(q);
  const placed = lines
    .map((l) => {
      const c = centre(l);
      const left = cardCoords(q, l.x, c.y);
      return { l, ...cardCoords(q, c.x, c.y), left: left.u, rh: size.h ? l.h / size.h : 0 };
    })
    .filter((p) => p.u > -0.08 && p.u < 1.08 && p.v > -0.08 && p.v < 1.08)
    .sort((a, b) => a.v - b.v || a.u - b.u);

  // Name: top 17% of the card, starting on the left half, real letters, a sensible height.
  // Mana cost reads as a short line on the right; type line sits much lower.
  const titleCands = placed
    .filter((p) => p.v > -0.06 && p.v < 0.17 && p.left < 0.5 && letters(p.l.t) >= 3 && p.rh < 0.09)
    .sort((a, b) => a.v - b.v || a.u - b.u); // nothing prints above the name, so the top line wins
  const footer = placed.filter((p) => p.v > 0.84 && p.v < 1.07 && p.u < 0.8).map((p) => p.l.t);
  return {
    title: titleCands.map((p) => p.l.t),
    footer,
    all: placed.map((p) => p.l.t),
    placed: placed.map((p) => ({ t: p.l.t, u: p.u, v: p.v, rh: p.rh })),
  };
}

/** White / black / unknown from the average colour inside the card's edge. */
export function borderFrom(rgb: number[] | null): 'white' | 'black' | null {
  if (!rgb || rgb.length < 3) return null;
  const [R, G, B] = rgb;
  const lum = 0.2126 * R + 0.7152 * G + 0.0722 * B;
  const sat = Math.max(R, G, B) - Math.min(R, G, B);
  if (sat > 60) return null; // coloured: that's the frame or art, not a border
  if (lum > 160) return 'white';
  if (lum < 75) return 'black';
  return null;
}

/**
 * Smallest 4:3 photo size that still has plenty of detail for the text reader
 * (long side ≥ 1600 px). Full 12 MP photos take several times longer to save and
 * decode, for no gain in accuracy.
 */
export function pickPictureSize(sizes: string[] | undefined): string | undefined {
  const parsed = (sizes ?? [])
    .map((s) => {
      const m = /^(\d+)x(\d+)$/.exec(s);
      return m ? { s, a: Math.max(+m[1], +m[2]), b: Math.min(+m[1], +m[2]) } : null;
    })
    .filter((x): x is { s: string; a: number; b: number } => !!x && Math.abs(x.a / x.b - 4 / 3) < 0.02);
  if (!parsed.length) return undefined;
  const big = parsed.filter((x) => x.a >= 1600).sort((x, y) => x.a - y.a);
  return (big[0] ?? parsed.sort((x, y) => y.a - x.a)[0]).s;
}
