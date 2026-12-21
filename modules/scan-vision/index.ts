import { requireOptionalNativeModule } from 'expo-modules-core';

/** What one look at the camera photo found, in viewfinder pixels. */
export interface VisionLine {
  t: string;
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface VisionResult {
  lines: VisionLine[];
  /** tl.x, tl.y, tr.x, tr.y, br.x, br.y, bl.x, bl.y, score, or null when no card edges were found */
  card: number[] | null;
  /** average RGB just inside the card's left and right edges */
  border: number[] | null;
  /** art fingerprint of the found card (8 x 6 x RGB, normalised), null without a card */
  art: number[] | null;
  /** fingerprint of the WHOLE straightened card (same format as art), for alt arts / parallels */
  whole?: number[] | null;
  /** ShinePrint: 6 x 8 cells x [brightness, top-5% brightness, red-green, yellow-blue], for foil detection */
  shine?: number[] | null;
  /** CardHash of the whole card: 8 words of bits + 72 colour values */
  hash?: number[] | null;
  /** closest cards in the loaded picture databases, best first (when any are loaded) */
  matches?: { g: string; i: number; d: number }[] | null;
  /** [sharpness, glare share, mean brightness] of the straightened card (FrameQuality.java) */
  quality?: number[] | null;
  /** detail look only: close-up region prints (RegionPrint) of the straightened card */
  regions?: number[] | null;
  /** detail look only: text read from the straightened card, placed exactly (u, v 0..1) */
  cardLines?: { t: string; u: number; v: number; rh: number }[] | null;
  /** detail look only: text from the Japanese / Korean / Chinese readers, when they ran */
  cjk?: string[] | null;
  ms: number;
  /** analyzeView only: false when the camera frame couldn't be copied */
  grabbed?: boolean;
}

const Native = requireOptionalNativeModule<{
  analyze(uri: string, finderW: number, finderH: number): Promise<VisionResult>;
  analyzeView(viewTag: number, finderW: number, finderH: number): Promise<VisionResult>;
  artDistance(sig: number[], urls: string[]): Promise<number[]>;
  loadIndex(game: string, path: string): Promise<number>;
  analyzeViewDetail(viewTag: number, finderW: number, finderH: number): Promise<VisionResult>;
  analyzeDetail(uri: string, finderW: number, finderH: number): Promise<VisionResult>;
  detailDistance(sig: number[], urls: string[]): Promise<number[]>;
  indexCounts(): Record<string, number>;
  matchIndex(hash: number[], k: number): Promise<{ g: string; i: number; d: number }[]>;
  bootCheck(): string | null;
  bootOk(): boolean;
  saveCrash(text: string): boolean;
}>('TCGScanVision');

export const visionAvailable = !!Native;

export function analyze(uri: string, finderW: number, finderH: number): Promise<VisionResult> {
  if (!Native) return Promise.reject(new Error('TCGScanVision is not available on this platform'));
  return Native.analyze(uri, finderW, finderH);
}

/** Reads the frame the camera preview shows right now: no shutter, no photo file. */
export function analyzeView(viewTag: number, finderW: number, finderH: number): Promise<VisionResult> {
  if (!Native?.analyzeView) return Promise.reject(new Error('analyzeView not available'));
  return Native.analyzeView(viewTag, finderW, finderH);
}

/** Distance from a scanned art fingerprint to each image's art (lower = closer, 9 = failed). */
export function artDistance(sig: number[], urls: string[]): Promise<number[]> {
  if (!Native?.artDistance) return Promise.resolve(urls.map(() => 9));
  return Native.artDistance(sig, urls).catch(() => urls.map(() => 9));
}

/** Saved report from a crash on the previous run (null if it went fine). Marks this run as starting. */
export function bootCheck(): string | null {
  try {
    return Native?.bootCheck() ?? null;
  } catch {
    return null;
  }
}
export function bootOk() {
  try {
    Native?.bootOk();
  } catch {}
}
export function saveCrash(text: string) {
  try {
    Native?.saveCrash(text);
  } catch {}
}

/** Load a game's picture database (a downloaded .bin.gz). Resolves to the card count, or 0. */
export function loadIndex(game: string, path: string): Promise<number> {
  if (!Native?.loadIndex) return Promise.resolve(0);
  return Native.loadIndex(game, path).catch(() => 0);
}

export function indexCounts(): Record<string, number> {
  try {
    return Native?.indexCounts?.() ?? {};
  } catch {
    return {};
  }
}

export function matchIndex(hash: number[], k = 12): Promise<{ g: string; i: number; d: number }[]> {
  if (!Native?.matchIndex) return Promise.resolve([]);
  return Native.matchIndex(hash, k).catch(() => []);
}

/** Detail look from the live preview (see the module): sharper text, other scripts, close-ups. */
export function analyzeViewDetail(viewTag: number, finderW: number, finderH: number): Promise<VisionResult> {
  if (!Native?.analyzeViewDetail) return Promise.reject(new Error('analyzeViewDetail not available'));
  return Native.analyzeViewDetail(viewTag, finderW, finderH);
}

export function analyzeDetail(uri: string, finderW: number, finderH: number): Promise<VisionResult> {
  if (!Native?.analyzeDetail) return Promise.reject(new Error('analyzeDetail not available'));
  return Native.analyzeDetail(uri, finderW, finderH);
}

/** Close-up distance from the camera card's region prints to each image (lower = closer, 9 = failed). */
export function detailDistance(sig: number[], urls: string[]): Promise<number[]> {
  if (!Native?.detailDistance) return Promise.resolve(urls.map(() => 9));
  return Native.detailDistance(sig, urls).catch(() => urls.map(() => 9));
}
