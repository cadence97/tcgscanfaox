package expo.modules.tcgscanvision;

/**
 * Is this frame worth recognising? Measured on the straightened card (126 x 176), so the
 * table and background never count.
 *
 *   sharp  variance of the Laplacian of brightness (focus / motion blur; higher = sharper)
 *   glare  share of the card that is blown out (brightness >= 248): sleeves, foil, lamps
 *   dark   mean brightness (0..255)
 *
 * Thresholds live in src/scan/quality.ts and were set by tools/bench-quality: recognition
 * stays reliable above them and falls off below. Pure Java so it can be tested on a desktop.
 */
public final class FrameQuality {
  private FrameQuality() {}

  /** px: ARGB, w x h. Returns {sharp, glare, dark}. */
  public static double[] measure(int[] px, int w, int h) {
    int x0 = (int) (w * 0.06), x1 = (int) (w * 0.94), y0 = (int) (h * 0.05), y1 = (int) (h * 0.95);
    int cw = x1 - x0, ch = y1 - y0;
    double[] g = new double[cw * ch];
    double sum = 0;
    int blown = 0;
    for (int y = 0; y < ch; y++)
      for (int x = 0; x < cw; x++) {
        int c = px[(y + y0) * w + x + x0];
        double l = 0.2126 * ((c >> 16) & 255) + 0.7152 * ((c >> 8) & 255) + 0.0722 * (c & 255);
        g[y * cw + x] = l;
        sum += l;
        if (l >= 248) blown++;
      }
    double m = 0, m2 = 0;
    int n = 0;
    for (int y = 1; y < ch - 1; y++)
      for (int x = 1; x < cw - 1; x++) {
        int i = y * cw + x;
        double lap = g[i - 1] + g[i + 1] + g[i - cw] + g[i + cw] - 4 * g[i];
        m += lap;
        m2 += lap * lap;
        n++;
      }
    m /= Math.max(1, n);
    double var = m2 / Math.max(1, n) - m * m;
    return new double[] {var, blown / (double) (cw * ch), sum / (cw * ch)};
  }
}
