import type { Finish, Game } from '../games/types';

/**
 * Foil / holo / reverse-holo detector.
 *
 * A plain card under a lamp shows ONE white glare spot that slides across it as you tilt.
 * Foil shows a rainbow: many cells change colour (red-green / yellow-blue swing) as the
 * angle changes, and the bright spots flicker. Where it happens tells the finish:
 *   - everywhere ............... foil (Magic, One Piece, Riftbound) / full-art holo
 *   - only inside the art box .. holo (Pokémon) / art-only foil
 *   - everywhere BUT the art ... reverse holo (Pokémon)
 *
 * Input: ShinePrint grids (6 x 8 cells x [brightness, top-5% brightness, red-green,
 * yellow-blue]) from consecutive frames of the same card. No single frame can tell,
 * so the user gives the card a small tilt; 6+ frames are enough.
 *
 * The thresholds are first guesses; the Sanctum "foil readout" shows the raw scores so
 * they can be tuned on real cards. The finish toggle always stays as the override.
 */
export const GW = 6;
export const GH = 8;
const K = 4;

/** Art box rows (0..GH) per game, for telling holo from reverse holo. */
const ART_ROWS: Record<Game, [number, number]> = {
  mtg: [1, 4],
  pokemon: [1, 4],
  onepiece: [0, 6],
  riftbound: [1, 4],
};

export interface FoilVerdict {
  finish: Finish | null; // null: not sure yet
  confidence: number; // 0..1
  frames: number;
  /** raw scores, for tuning on real cards */
  art: number;
  rest: number;
  glare: number;
}

const cell = (f: number[], gx: number, gy: number, k: number) => f[(gy * GW + gx) * K + k];

/** per-cell rainbow + sparkle score across the frames (higher = more foil-like) */
export function cellScores(frames: number[][]): number[] {
  const n = frames.length;
  const out = new Array(GW * GH).fill(0);
  if (n < 2) return out;
  // exposure drift: the phone's auto-exposure changes everything at once, so take it out
  const med = frames.map((f) => {
    const ls = Array.from({ length: GW * GH }, (_, i) => f[i * K]).sort((a, b) => a - b);
    return Math.max(20, ls[ls.length >> 1]);
  });
  for (let i = 0; i < GW * GH; i++) {
    let ma = 0, mb = 0, mh = 0;
    for (let t = 0; t < n; t++) {
      ma += frames[t][i * K + 2];
      mb += frames[t][i * K + 3];
      mh += frames[t][i * K + 1] / med[t];
    }
    ma /= n; mb /= n; mh /= n;
    let va = 0, vh = 0;
    for (let t = 0; t < n; t++) {
      va += (frames[t][i * K + 2] - ma) ** 2 + (frames[t][i * K + 3] - mb) ** 2;
      vh += (frames[t][i * K + 1] / med[t] - mh) ** 2;
    }
    const colourSwing = Math.sqrt(va / n); // in opponent-colour units (0..~60)
    const sparkle = Math.sqrt(vh / n) * 100; // in % of the frame's median brightness
    out[i] = colourSwing + 0.35 * sparkle;
  }
  return out;
}

/**
 * Glare from a plain glossy card is white and lives in few cells; foil is colourful
 * and spread out. Share of cells whose highlight swings without any colour swing.
 */
function glareShare(frames: number[][]): number {
  const n = frames.length;
  let white = 0;
  for (let i = 0; i < GW * GH; i++) {
    let lo = 255, hi = 0, clo = 1e9, chi = -1e9;
    for (let t = 0; t < n; t++) {
      const h = frames[t][i * K + 1];
      const c = Math.hypot(frames[t][i * K + 2], frames[t][i * K + 3]);
      lo = Math.min(lo, h); hi = Math.max(hi, h);
      clo = Math.min(clo, c); chi = Math.max(chi, c);
    }
    if (hi - lo > 40 && chi - clo < 8) white++;
  }
  return white / (GW * GH);
}

export function judgeFoil(frames: number[][], game: Game, finishes: Finish[] = ['normal', 'foil']): FoilVerdict {
  const n = frames.length;
  const base: FoilVerdict = { finish: null, confidence: 0, frames: n, art: 0, rest: 0, glare: 0 };
  if (n < 6) return base;
  const s = cellScores(frames);
  const [r0, r1] = ART_ROWS[game];
  let art = 0, rest = 0, na = 0, nr = 0;
  for (let gy = 0; gy < GH; gy++)
    for (let gx = 0; gx < GW; gx++) {
      const v = s[gy * GW + gx];
      // ignore the outermost columns: card edges and fingers live there
      if (gx === 0 || gx === GW - 1) continue;
      if (gy >= r0 && gy <= r1) (art += v), na++;
      else (rest += v), nr++;
    }
  art /= Math.max(1, na);
  rest /= Math.max(1, nr);
  const glare = glareShare(frames);
  const v: FoilVerdict = { ...base, art: +art.toFixed(2), rest: +rest.toFixed(2), glare: +glare.toFixed(2) };

  const SHINY = 7; // score above which a region counts as foil
  const PLAIN = 3.5; // below this it's clearly not
  const shinyArt = art > SHINY;
  const shinyRest = rest > SHINY;
  const can = (f: Finish) => finishes.includes(f);
  const conf = (x: number) => Math.max(0, Math.min(1, x));

  if (!shinyArt && !shinyRest) {
    if (art < PLAIN && rest < PLAIN) return { ...v, finish: can('normal') ? 'normal' : finishes[0], confidence: conf(1 - Math.max(art, rest) / PLAIN + 0.3) };
    return v; // in between: keep watching
  }
  if (glare > 0.25 && Math.max(art, rest) < SHINY * 1.6) return v; // looks like lamp glare, not foil

  if (game === 'pokemon') {
    if (shinyArt && !shinyRest && rest < art * 0.55 && can('holo')) return { ...v, finish: 'holo', confidence: conf((art - rest) / SHINY) };
    if (shinyRest && !shinyArt && art < rest * 0.55 && can('reverse')) return { ...v, finish: 'reverse', confidence: conf((rest - art) / SHINY) };
    // whole card shimmering: full-art holo (or a reverse of a holo-only print)
    if (can('holo')) return { ...v, finish: 'holo', confidence: conf(Math.min(art, rest) / SHINY - 0.2) };
    if (can('reverse')) return { ...v, finish: 'reverse', confidence: 0.5 };
  }
  const shiny: Finish = can('foil') ? 'foil' : can('etched') ? 'etched' : can('holo') ? 'holo' : finishes[finishes.length - 1];
  return { ...v, finish: shiny, confidence: conf(Math.max(art, rest) / (SHINY * 2)) };
}

/** Collects frames of the card currently in view and re-judges as they come in. */
export class FoilWatcher {
  private frames: number[][] = [];
  private key: string | null = null;
  constructor(private max = 14) {}
  reset(key: string | null = null) {
    this.frames = [];
    this.key = key;
  }
  get current() {
    return this.key;
  }
  push(key: string, shine: number[] | null | undefined) {
    if (!shine || shine.length !== GW * GH * K) return;
    if (key !== this.key) this.reset(key);
    this.frames.push(shine);
    if (this.frames.length > this.max) this.frames.shift();
  }
  judge(game: Game, finishes?: Finish[]) {
    return judgeFoil(this.frames, game, finishes);
  }
}
