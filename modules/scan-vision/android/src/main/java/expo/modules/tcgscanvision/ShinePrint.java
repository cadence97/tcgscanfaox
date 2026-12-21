package expo.modules.tcgscanvision;

/**
 * Raw light readings across a straightened card, for telling foils from plain cards.
 *
 * The card (already flattened to a rectangle) is cut into a 6 x 8 grid. For each cell:
 *   [0] mean brightness        (0..255)
 *   [1] brightest 5% of pixels (0..255)  — specular highlights
 *   [2] mean red-green         (-255..255) — opponent colour, for the rainbow shift
 *   [3] mean yellow-blue       (-255..255)
 *
 * Unlike ArtPrint nothing is normalised here: a foil is recognised by how these numbers
 * CHANGE between frames as the card tilts (see src/scan/foil.ts). Pure Java so it can be
 * tested on a desktop JVM.
 */
public final class ShinePrint {
  private ShinePrint() {}

  public static final int GW = 6, GH = 8, K = 4;

  /** pixels: ARGB, w x h, the whole card. */
  public static float[] fromPixels(int[] px, int w, int h) {
    float[] out = new float[GW * GH * K];
    int[][] hist = new int[GW * GH][32];
    double[] sumL = new double[GW * GH], sumA = new double[GW * GH], sumB = new double[GW * GH];
    int[] cnt = new int[GW * GH];
    for (int y = 0; y < h; y++) {
      int gy = Math.min(GH - 1, y * GH / h);
      for (int x = 0; x < w; x++) {
        int gx = Math.min(GW - 1, x * GW / w);
        int c = px[y * w + x], i = gy * GW + gx;
        int r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
        int l = (r * 54 + g * 183 + b * 19) >> 8;
        sumL[i] += l;
        sumA[i] += r - g;
        sumB[i] += (r + g) / 2.0 - b;
        hist[i][l >> 3]++;
        cnt[i]++;
      }
    }
    for (int i = 0; i < GW * GH; i++) {
      int n = Math.max(1, cnt[i]);
      int need = Math.max(1, n / 20), acc = 0, bin = 31;
      for (; bin > 0; bin--) {
        acc += hist[i][bin];
        if (acc >= need) break;
      }
      out[i * K] = (float) (sumL[i] / n);
      out[i * K + 1] = bin * 8 + 4;
      out[i * K + 2] = (float) (sumA[i] / n);
      out[i * K + 3] = (float) (sumB[i] / n);
    }
    return out;
  }
}
