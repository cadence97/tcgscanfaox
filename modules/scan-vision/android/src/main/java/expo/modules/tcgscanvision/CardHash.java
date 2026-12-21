package expo.modules.tcgscanvision;

/**
 * CardHash v1, the phone's copy of src/vision/cardHash.ts. The picture database is built
 * with the TypeScript version, so the two MUST stay identical (tools/test-cardhash.ts
 * checks them against each other). Pure Java so it can be tested on a desktop JVM.
 *
 *   bits  (8 ints = 256 bits): perceptual hash of the brightness, 16 x 16 lowest DCT frequencies
 *   color (72 bytes): 4 x 6 grid of brightness, red-green, yellow-blue, cast/exposure removed
 */
public final class CardHash {
  private CardHash() {}

  public static final int HW = 32, HH = 44, N = 16, CW = 4, CH = 6, COLOR_LEN = CW * CH * 3;
  public static final double INSET = 0.035;

  private static final double[] COS_X = new double[N * HW];
  private static final double[] COS_Y = new double[N * HH];
  static {
    for (int u = 0; u < N; u++) for (int x = 0; x < HW; x++) COS_X[u * HW + x] = Math.cos((Math.PI * (2 * x + 1) * u) / (2 * HW));
    for (int v = 0; v < N; v++) for (int y = 0; y < HH; y++) COS_Y[v * HH + y] = Math.cos((Math.PI * (2 * y + 1) * v) / (2 * HH));
  }

  /** px: ARGB ints, w x h, the whole straightened card. Returns [bits(8 ints as long), color(72)] packed in one double[] of length 80 for the JS bridge. */
  public static double[] fromPixels(int[] px, int w, int h) {
    return fromPixels(px, w, h, DEFAULT_BOX);
  }

  /** The part of the card to fingerprint: {x0, y0, x1, y1} as fractions. */
  public static final double[] DEFAULT_BOX = {INSET, INSET, 1 - INSET, 1 - INSET};

  /** Second looks when the first isn't confident: sleeves, rushed edges. Same list as RETRY_BOXES in cardHash.ts. */
  public static final double[][] RETRY_BOXES = {
    {0.065, 0.06, 0.935, 0.94},
    {0.09, 0.08, 0.91, 0.92},
    {0.06, 0.035, 0.94, 0.965},
    {0.035, 0.06, 0.965, 0.94},
    {0.015, 0.035, 0.945, 0.965},
    {0.055, 0.035, 0.985, 0.965},
    {0.035, 0.015, 0.965, 0.945},
    {0.035, 0.055, 0.965, 0.985},
  };

  public static double[] fromPixels(int[] px, int w, int h, double[] box) {
    double[] rgb = shrink(px, w, h, box);
    int[] bits = new int[8];
    byte[] color = new byte[COLOR_LEN];
    hash(rgb, bits, color);
    double[] out = new double[8 + COLOR_LEN];
    for (int i = 0; i < 8; i++) out[i] = bits[i] & 0xffffffffL;
    for (int i = 0; i < COLOR_LEN; i++) out[8 + i] = color[i];
    return out;
  }

  static double[] shrink(int[] px, int w, int h, double[] box) {
    double[] out = new double[HW * HH * 3];
    double x0 = w * box[0], x1 = w * box[2], y0 = h * box[1], y1 = h * box[3];
    double sx = (x1 - x0) / HW, sy = (y1 - y0) / HH;
    for (int gy = 0; gy < HH; gy++) {
      int ya = (int) Math.floor(y0 + gy * sy), yb = Math.max(ya + 1, (int) Math.floor(y0 + (gy + 1) * sy));
      for (int gx = 0; gx < HW; gx++) {
        int xa = (int) Math.floor(x0 + gx * sx), xb = Math.max(xa + 1, (int) Math.floor(x0 + (gx + 1) * sx));
        double r = 0, g = 0, b = 0;
        int n = 0;
        for (int y = ya; y < yb && y < h; y++) {
          for (int x = xa; x < xb && x < w; x++) {
            int c = px[y * w + x];
            r += (c >> 16) & 255;
            g += (c >> 8) & 255;
            b += c & 255;
            n++;
          }
        }
        int o = (gy * HW + gx) * 3;
        n = Math.max(1, n);
        out[o] = r / n;
        out[o + 1] = g / n;
        out[o + 2] = b / n;
      }
    }
    return out;
  }

  static void hash(double[] rgb, int[] bits, byte[] color) {
    double[] L = new double[HW * HH];
    for (int i = 0; i < HW * HH; i++) L[i] = 0.2126 * rgb[i * 3] + 0.7152 * rgb[i * 3 + 1] + 0.0722 * rgb[i * 3 + 2];
    double[] tmp = new double[HH * N];
    for (int y = 0; y < HH; y++)
      for (int u = 0; u < N; u++) {
        double s = 0;
        for (int x = 0; x < HW; x++) s += L[y * HW + x] * COS_X[u * HW + x];
        tmp[y * N + u] = s;
      }
    double[] coef = new double[N * N];
    for (int v = 0; v < N; v++)
      for (int u = 0; u < N; u++) {
        double s = 0;
        for (int y = 0; y < HH; y++) s += tmp[y * N + u] * COS_Y[v * HH + y];
        coef[v * N + u] = s;
      }
    double[] ac = new double[N * N - 1];
    System.arraycopy(coef, 1, ac, 0, ac.length);
    java.util.Arrays.sort(ac);
    double med = (ac[(ac.length - 1) >> 1] + ac[ac.length >> 1]) / 2;
    for (int i = 1; i < N * N; i++) if (coef[i] > med) bits[i >> 5] |= 1 << (i & 31);

    double[] cells = new double[CW * CH * 3];
    double[] cnt = new double[CW * CH];
    for (int y = 0; y < HH; y++) {
      int cy = Math.min(CH - 1, (y * CH) / HH);
      for (int x = 0; x < HW; x++) {
        int cx = Math.min(CW - 1, (x * CW) / HW);
        int c = cy * CW + cx, i = (y * HW + x) * 3;
        double r = rgb[i], g = rgb[i + 1], b = rgb[i + 2];
        cells[c * 3] += L[y * HW + x];
        cells[c * 3 + 1] += r - g;
        cells[c * 3 + 2] += (r + g) / 2 - b;
        cnt[c]++;
      }
    }
    double[] m = new double[3];
    for (int c = 0; c < CW * CH; c++) for (int k = 0; k < 3; k++) m[k] += (cells[c * 3 + k] /= cnt[c]) / (CW * CH);
    double sd = 0;
    for (int c = 0; c < CW * CH; c++) sd += Math.pow(cells[c * 3] - m[0], 2);
    sd = Math.sqrt(sd / (CW * CH)) + 8;
    for (int c = 0; c < CW * CH; c++) {
      color[c * 3] = clamp(((cells[c * 3] - m[0]) / sd) * 40);
      color[c * 3 + 1] = clamp((cells[c * 3 + 1] - m[1]) * 0.75);
      color[c * 3 + 2] = clamp((cells[c * 3 + 2] - m[2]) * 0.75);
    }
  }

  private static byte clamp(double v) {
    return (byte) Math.max(-127, Math.min(127, Math.round(v)));
  }
}
