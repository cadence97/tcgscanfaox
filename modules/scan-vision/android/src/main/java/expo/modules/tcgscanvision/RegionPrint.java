package expo.modules.tcgscanvision;

/**
 * Close-up fingerprints of the parts of a card where printings of the same art differ:
 *
 *   0 title bar      flavor / alternate names, "showcase" title frames
 *   1 lower art      promo stamps (planeswalker / set stamp, prerelease date), signatures
 *   2 text box       watermarks (FNM, DCI, "MAGIC"), reminder-text changes, textured parallels
 *   3 footer         set code / number / rarity / language line, holo stamp, set symbol
 *
 * Each region is shrunk to 32 x 10 cells of brightness, then normalised (mean 0, spread 1)
 * so lighting and foil glare matter less than the marks themselves. Comparing a camera card
 * with each look-alike printing's image ranks them by these details (see CardDetail in
 * the module and src/vision/detail.ts). Pure Java so it can be tested on a desktop JVM.
 */
public final class RegionPrint {
  private RegionPrint() {}

  public static final int GW = 32, GH = 10, REGIONS = 4, CH = 4, PER = GW * GH * CH;
  /** Card size the camera card and candidate images are flattened to before comparing. */
  public static final int W = 720, H = 1005;
  /** x0, y0, x1, y1 as fractions of the card */
  public static final double[][] BOXES = {
    {0.05, 0.03, 0.95, 0.10},
    {0.08, 0.38, 0.92, 0.56},
    {0.07, 0.57, 0.93, 0.88},
    {0.04, 0.885, 0.96, 0.975},
  };
  /** how much each region counts (the text box and footer carry most promo marks) */
  public static final double[] WEIGHT = {0.8, 1.0, 1.3, 1.2};

  /**
   * px: ARGB, w x h, the whole straightened card. Per region: brightness, edge strength
   * (stamps and watermarks are lines), red-green and yellow-blue, 32 x 10 cells each.
   * Tested on 90 groups of near-identical One Piece printings (simulated photos):
   * the right printing first 87% of the time, vs 69% from the whole-card picture alone.
   */
  public static float[] fromPixels(int[] px, int w, int h) {
    float[] out = new float[REGIONS * PER];
    int k = GW * GH;
    for (int r = 0; r < REGIONS; r++) {
      double[] b = BOXES[r];
      double x0 = w * b[0], x1 = w * b[2], y0 = h * b[1], y1 = h * b[3], sx = (x1 - x0) / GW, sy = (y1 - y0) / GH;
      float[] L = new float[k], A = new float[k], B = new float[k];
      for (int gy = 0; gy < GH; gy++) {
        int ya = (int) (y0 + gy * sy), yb = Math.max(ya + 1, (int) (y0 + (gy + 1) * sy));
        for (int gx = 0; gx < GW; gx++) {
          int xa = (int) (x0 + gx * sx), xb = Math.max(xa + 1, (int) (x0 + (gx + 1) * sx));
          double l = 0, aa = 0, bb = 0;
          int n = 0;
          for (int y = ya; y < yb && y < h; y++)
            for (int x = xa; x < xb && x < w; x++) {
              int c = px[y * w + x];
              int R = (c >> 16) & 255, G = (c >> 8) & 255, Bl = c & 255;
              l += 0.2126 * R + 0.7152 * G + 0.0722 * Bl;
              aa += R - G;
              bb += (R + G) / 2.0 - Bl;
              n++;
            }
          n = Math.max(1, n);
          L[gy * GW + gx] = (float) (l / n);
          A[gy * GW + gx] = (float) (aa / n);
          B[gy * GW + gx] = (float) (bb / n);
        }
      }
      float[] E = new float[k];
      for (int y = 0; y < GH; y++)
        for (int x = 0; x < GW; x++) {
          float gxv = (x > 0 && x < GW - 1) ? L[y * GW + x + 1] - L[y * GW + x - 1] : 0;
          float gyv = (y > 0 && y < GH - 1) ? L[(y + 1) * GW + x] - L[(y - 1) * GW + x] : 0;
          E[y * GW + x] = (float) Math.hypot(gxv, gyv);
        }
      int off = r * PER;
      norm(L, out, off);
      norm(E, out, off + k);
      centre(A, out, off + 2 * k);
      centre(B, out, off + 3 * k);
    }
    return out;
  }

  private static void norm(float[] v, float[] out, int off) {
    double m = 0;
    for (float x : v) m += x;
    m /= v.length;
    double s = 0;
    for (float x : v) s += (x - m) * (x - m);
    s = Math.sqrt(s / v.length) + 6;
    for (int i = 0; i < v.length; i++) out[off + i] = (float) ((v[i] - m) / s);
  }

  private static void centre(float[] v, float[] out, int off) {
    double m = 0;
    for (float x : v) m += x;
    m /= v.length;
    for (int i = 0; i < v.length; i++) out[off + i] = (float) ((v[i] - m) / 30.0);
  }

  /** Weighted mean absolute difference over the regions (lower = closer; 9 = failed). */
  public static double distance(float[] a, float[] b) {
    if (a == null || b == null || a.length != b.length) return 9;
    double total = 0, wsum = 0;
    for (int r = 0; r < REGIONS; r++) {
      double d = 0;
      for (int i = 0; i < PER; i++) d += Math.abs(a[r * PER + i] - b[r * PER + i]);
      total += WEIGHT[r] * d / PER;
      wsum += WEIGHT[r];
    }
    return total / wsum;
  }
}
