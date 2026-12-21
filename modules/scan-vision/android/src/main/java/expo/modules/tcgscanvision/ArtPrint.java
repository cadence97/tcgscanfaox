package expo.modules.tcgscanvision;

/**
 * A tiny "fingerprint" of a card's artwork: the art box shrunk to an 8 x 6 grid of colours,
 * with each colour channel normalised (mean 0, spread 1) so a dim room or a warm lamp
 * doesn't change it much. Two fingerprints of the same art are close; different art isn't.
 * Pure Java so it can be tested on a desktop JVM.
 */
public final class ArtPrint {
  private ArtPrint() {}

  public static final int GW = 8, GH = 6;

  /** pixels: ARGB, w x h, already cropped to the art box. */
  public static float[] fromPixels(int[] px, int w, int h) {
    float[] sum = new float[GW * GH * 3];
    int[] cnt = new int[GW * GH];
    for (int y = 0; y < h; y++) {
      int gy = Math.min(GH - 1, y * GH / h);
      for (int x = 0; x < w; x++) {
        int gx = Math.min(GW - 1, x * GW / w);
        int c = px[y * w + x], i = gy * GW + gx;
        sum[i * 3] += (c >> 16) & 255;
        sum[i * 3 + 1] += (c >> 8) & 255;
        sum[i * 3 + 2] += c & 255;
        cnt[i]++;
      }
    }
    for (int i = 0; i < GW * GH; i++) {
      int n = Math.max(1, cnt[i]);
      for (int ch = 0; ch < 3; ch++) sum[i * 3 + ch] /= n;
    }
    // normalise each channel across the grid
    for (int ch = 0; ch < 3; ch++) {
      double m = 0, v = 0;
      for (int i = 0; i < GW * GH; i++) m += sum[i * 3 + ch];
      m /= GW * GH;
      for (int i = 0; i < GW * GH; i++) v += Math.pow(sum[i * 3 + ch] - m, 2);
      double sd = Math.sqrt(v / (GW * GH)) + 8; // +8: flat art doesn't blow up
      for (int i = 0; i < GW * GH; i++) sum[i * 3 + ch] = (float) ((sum[i * 3 + ch] - m) / sd);
    }
    return sum;
  }

  /** Mean absolute difference: about 0.2 for the same art, 0.7+ for different art. */
  public static double distance(float[] a, float[] b) {
    if (a == null || b == null || a.length != b.length) return 9;
    double d = 0;
    for (int i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i]);
    return d / a.length;
  }
}
