/**
 * Frame quality gates, measured on the straightened card by FrameQuality.java.
 *
 * Set from tools/bench-quality.ts (1,440 simulated photos across blur, motion and lamp glare,
 * against all 4,534 One Piece images):
 *   - Blur hardly matters for recognising the card by its picture (98–99% even very blurry),
 *     but small print (set code, collector number, promo stamps) needs a sharp frame, so the
 *     detail look waits for one.
 *   - Glare is what breaks recognition: up to ~12% of the card blown out, 100% recognised;
 *     12–20%, 94%; over 20%, 40%. Frames past GLARE_SKIP aren't worth recognising: the
 *     scanner asks you to tilt the card away from the light instead.
 *   - No setting produced a wrong card; bad frames only made the scanner unsure.
 */
export interface FrameQualityReading {
  /** variance of the Laplacian at 126 x 176 (blur σ 1.5 ≈ 5500, σ 3 ≈ 1300, σ 5 ≈ 340) */
  sharp: number;
  /** share of the card that's blown out (0..1) */
  glare: number;
  /** mean brightness 0..255 */
  dark: number;
}

export const GLARE_WARN = 0.12;
export const GLARE_SKIP = 0.2;
/** sharp enough to read small print in the detail look (≈ blur σ 2.5 or better) */
export const SHARP_FOR_TEXT = 1500;
export const TOO_DARK = 40;

export type QualityHint = null | 'glare' | 'dark' | 'blurry';

export function judgeQuality(q: FrameQualityReading | null | undefined): { recognise: boolean; readText: boolean; hint: QualityHint } {
  if (!q) return { recognise: true, readText: true, hint: null };
  if (q.glare >= GLARE_SKIP) return { recognise: false, readText: false, hint: 'glare' };
  if (q.dark < TOO_DARK) return { recognise: true, readText: false, hint: 'dark' };
  const readText = q.sharp >= SHARP_FOR_TEXT && q.glare < GLARE_WARN;
  return { recognise: true, readText, hint: q.glare >= GLARE_WARN ? 'glare' : null };
}
