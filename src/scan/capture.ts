import { CameraView } from 'expo-camera';
import { File } from 'expo-file-system';
import { findNodeHandle } from 'react-native';
import { analyze, analyzeDetail, analyzeView, analyzeViewDetail, visionAvailable, VisionResult } from '../../modules/scan-vision';
import { Border } from './match';
import type { PlacedLine } from '../games/types';
import type { FrameQualityReading } from './quality';
import { borderFrom, Quad, quadSize, readRegions, Rect, rectQuad, textFits } from './layout';

/**
 * Two ways to look at the card, both read on the phone:
 *  - glance(): copies the frame the live preview is showing (no shutter, ~20 ms) and
 *    reads it. This is what auto-scan runs several times a second.
 *  - look(): takes a real photo first. Sharper, slower: used when a card sits in the
 *    frame but glances can't read it (focus, glare).
 */
export type { Rect } from './layout';
export { pickPictureSize } from './layout';

export interface Look {
  title: string[];
  footer: string[];
  whole: string[];
  border: Border;
  /** the card's outline (viewfinder px) when its edges were found and agree with the text */
  quad: Quad | null;
  /** art fingerprint of the found card, for picking the printing by its picture */
  art: number[] | null;
  /** whole-card fingerprint (alt arts, parallels, SIRs) */
  cardPrint: number[] | null;
  /** light readings for the foil detector */
  shine: number[] | null;
  /** every line placed on the card (u, v 0..1) */
  placed: PlacedLine[];
  /** closest cards in the picture database (all games), best first */
  picture: { g: string; i: number; d: number }[] | null;
  /** how usable the card in this frame is (see quality.ts) */
  quality: FrameQualityReading | null;
  /** detail look only (see detailLook) */
  cardLines?: PlacedLine[];
  regions?: number[] | null;
  cjk?: string[];
  /** some text was seen at all */
  anyText: boolean;
  /** a card was found but it's small in the frame */
  far: boolean;
  ms: number;
}

export const ocrAvailable = visionAvailable;

function toLook(r: VisionResult, guide: Rect, t0: number): Look {
  const found = r.card ? r.card.slice(0, 8) : null;
  const quad = found && textFits(r.lines, found) ? found : null;
  const regions = readRegions(r.lines, quad ?? rectQuad(guide));
  return {
    title: regions.title,
    footer: regions.footer,
    whole: regions.all,
    border: quad ? borderFrom(r.border) : null,
    quad,
    art: quad ? r.art ?? null : null,
    cardPrint: quad ? r.whole ?? null : null,
    shine: quad ? r.shine ?? null : null,
    placed: regions.placed,
    picture: quad ? r.matches ?? null : null,
    quality: quad && r.quality?.length === 3 ? { sharp: r.quality[0], glare: r.quality[1], dark: r.quality[2] } : null,
    cardLines: r.cardLines ?? undefined,
    regions: r.regions ?? null,
    cjk: r.cjk ?? undefined,
    anyText: r.lines.some((l) => /[A-Za-z]{3}/.test(l.t)),
    far: !!quad && quadSize(quad).w < guide.w * 0.5,
    ms: Date.now() - t0,
  };
}

let previewWorks = true;

/** Fast path: read the live preview frame. Returns null if the frame couldn't be copied. */
export async function glance(cam: CameraView, finder: { w: number; h: number }, guide: Rect): Promise<Look | null> {
  if (!previewWorks) return null;
  const t0 = Date.now();
  const tag = findNodeHandle(cam as any);
  if (!tag) return null;
  try {
    const r = await analyzeView(tag, finder.w, finder.h);
    if (r.grabbed === false) return null;
    return toLook(r, guide, t0);
  } catch (e: any) {
    // a phone that can't copy preview frames: use photos from now on
    if (/not available/i.test(String(e?.message))) previewWorks = false;
    return null;
  }
}

export const previewSupported = () => previewWorks;

/** Sharp path: a real photo, then read it. */
export async function look(cam: CameraView, finder: { w: number; h: number }, guide: Rect): Promise<Look | null> {
  const t0 = Date.now();
  let photo;
  try {
    photo = await cam.takePictureAsync({ quality: 0.6, shutterSound: false, exif: false });
  } catch {
    return null;
  }
  if (!photo?.uri) return null;
  try {
    return toLook(await analyze(photo.uri, finder.w, finder.h), guide, t0);
  } catch {
    return null;
  } finally {
    // a photo a second adds up fast: delete each one straight away
    try {
      new File(photo.uri).delete();
    } catch {}
  }
}

/**
 * Detail look: one sharper pass for the card already in view. Text is read from the
 * straightened card (exact positions, small print readable), Asian-language text is read
 * when there's little Latin text, and close-up region prints come back for ranking
 * look-alike printings. Live preview first, a photo if the preview can't be copied.
 */
export async function detailLook(cam: CameraView, finder: { w: number; h: number }, guide: Rect): Promise<Look | null> {
  const t0 = Date.now();
  const tag = findNodeHandle(cam as any);
  if (tag && previewWorks) {
    try {
      const r = await analyzeViewDetail(tag, finder.w, finder.h);
      if (r.grabbed !== false) return toLook(r, guide, t0);
    } catch {}
  }
  let photo;
  try {
    photo = await cam.takePictureAsync({ quality: 0.7, shutterSound: false, exif: false });
  } catch {
    return null;
  }
  if (!photo?.uri) return null;
  try {
    return toLook(await analyzeDetail(photo.uri, finder.w, finder.h), guide, t0);
  } catch {
    return null;
  } finally {
    try {
      new File(photo.uri).delete();
    } catch {}
  }
}
