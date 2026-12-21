package expo.modules.tcgscanvision;

/**
 * Finds a Magic card in a small greyscale frame (about 240 px wide).
 *
 * 1. Edge maps: pixels with a strong horizontal / vertical brightness change.
 * 2. A tiny Hough pass finds near-vertical and near-horizontal straight lines
 *    (slopes up to about 5 degrees, so a slightly tilted card still works).
 * 3. Every left/right/top/bottom combination is scored on how much of each side
 *    is really an edge, whether the sides are parallel and square, and whether
 *    the shape has a card's 63:88 proportions. Inner lines (art box, text box)
 *    fail the proportion test, so the outline lands on the card's real edge.
 *
 * Pure Java with no Android imports so it can be unit-tested on a desktop JVM.
 */
public final class CardFinder {
  private CardFinder() {}

  static final double CARD_ASPECT = 63.0 / 88.0;
  static final double[] SLOPES = {-0.09, -0.07, -0.05, -0.035, -0.02, -0.01, 0, 0.01, 0.02, 0.035, 0.05, 0.07, 0.09};
  static final int MAX_CAND = 9;

  /** Result: tl.x, tl.y, tr.x, tr.y, br.x, br.y, bl.x, bl.y, score (0..1) in input pixels, or null. */
  public static double[] find(int[] src, int w, int h) {
    if (w < 40 || h < 40 || src.length < w * h) return null;
    int[] g = blur(src, w, h);
    return find(g, w, h, 1.0);
  }

  static double[] find(int[] g, int w, int h, double sens) {
    int n = w * h;
    int[] ax = new int[n], ay = new int[n];
    long sum = 0;
    for (int y = 1; y < h - 1; y++) {
      for (int x = 1; x < w - 1; x++) {
        int i = y * w + x;
        int dx = Math.abs(g[i + 1] - g[i - 1]);
        int dy = Math.abs(g[i + w] - g[i - w]);
        ax[i] = dx;
        ay[i] = dy;
        sum += dx + dy;
      }
    }
    double mean = sum / (2.0 * (w - 2) * (h - 2));
    int t = (int) Math.max(6, Math.min(48, mean * 1.7 * sens));
    boolean[] vE = new boolean[n], hE = new boolean[n];
    for (int i = 0; i < n; i++) {
      vE[i] = ax[i] > t && ax[i] * 10 >= ay[i] * 8;
      hE[i] = ay[i] > t && ay[i] * 10 >= ax[i] * 8;
    }
    double[][] vc = lines(vE, w, h, true);
    double[][] hc = lines(hE, w, h, false);

    double best = -1;
    double[] bestL = null, bestR = null, bestT = null, bestB = null;
    for (double[] L : vc) {
      if (L[0] > w * 0.62) continue;
      for (double[] R : vc) {
        if (R[0] < w * 0.38 || R[0] - L[0] < w * 0.22) continue;
        if (Math.abs(L[1] - R[1]) > 0.045) continue;
        for (double[] T : hc) {
          if (T[0] > h * 0.62) continue;
          for (double[] B : hc) {
            if (B[0] < h * 0.38 || B[0] - T[0] < h * 0.2) continue;
            if (Math.abs(T[1] - B[1]) > 0.045) continue;
            double kv = (L[1] + R[1]) / 2, mh = (T[1] + B[1]) / 2;
            if (Math.abs(kv + mh) > 0.05) continue; // sides must be square to each other
            double[] tl = cross(L, T, w, h), tr = cross(R, T, w, h), br = cross(R, B, w, h), bl = cross(L, B, w, h);
            double wd = (dist(tl, tr) + dist(bl, br)) / 2, ht = (dist(tl, bl) + dist(tr, br)) / 2;
            if (ht < 1) continue;
            double aspect = wd / ht;
            if (aspect < 0.6 || aspect > 0.84) continue;
            double sl = seg(vE, w, h, tl, bl, true), sr = seg(vE, w, h, tr, br, true);
            double st = seg(hE, w, h, tl, tr, false), sb = seg(hE, w, h, bl, br, false);
            double mn = Math.min(Math.min(sl, sr), Math.min(st, sb));
            if (mn < 0.32) continue;
            double avg = (sl + sr + st + sb) / 4;
            double area = (wd * ht) / (w * (double) h);
            double score = 0.55 * avg + 0.45 * mn - 1.4 * Math.abs(aspect - CARD_ASPECT) + 0.5 * area;
            if (score > best) {
              best = score;
              bestL = L; bestR = R; bestT = T; bestB = B;
            }
          }
        }
      }
    }
    if (bestL == null || best < 0.42) return null;
    // The strongest rectangle is often the inner frame line (border to art frame has
    // more contrast than border to table). Push each side outward while a parallel
    // edge with decent support sits just outside it.
    double[] L = bestL.clone(), R = bestR.clone(), T = bestT.clone(), B = bestB.clone();
    for (int pass = 0; pass < 2; pass++) {
      double wd = R[0] - L[0], ht = B[0] - T[0];
      L = push(vE, w, h, L, T, B, -1, wd, true);
      R = push(vE, w, h, R, T, B, +1, wd, true);
      T = push(hE, w, h, T, L, R, -1, ht, false);
      B = push(hE, w, h, B, L, R, +1, ht, false);
    }
    double[] tl = cross(L, T, w, h), tr = cross(R, T, w, h), br = cross(R, B, w, h), bl = cross(L, B, w, h);
    double wd = (dist(tl, tr) + dist(bl, br)) / 2, ht = (dist(tl, bl) + dist(tr, br)) / 2;
    if (Math.abs(wd / ht - CARD_ASPECT) > 0.1) {
      tl = cross(bestL, bestT, w, h); tr = cross(bestR, bestT, w, h); br = cross(bestR, bestB, w, h); bl = cross(bestL, bestB, w, h);
    }
    return new double[] {tl[0], tl[1], tr[0], tr[1], br[0], br[1], bl[0], bl[1], Math.max(0, Math.min(1, best))};
  }

  /** Outermost parallel line within ~8% of the card size whose segment (between the two crossing sides) is mostly edge. */
  static double[] push(boolean[] e, int w, int h, double[] line, double[] c1, double[] c2, int dir, double size, boolean vertical) {
    double[] best = line;
    int maxStep = (int) Math.max(3, size * 0.11);
    for (int d = 2; d <= maxStep; d++) {
      for (double dk = -0.01; dk <= 0.0101; dk += 0.01) {
        double[] cand = {line[0] + dir * d, line[1] + dk};
        double[] p = vertical ? cross(cand, c1, w, h) : cross(c1, cand, w, h);
        double[] q = vertical ? cross(cand, c2, w, h) : cross(c2, cand, w, h);
        if (seg(e, w, h, p, q, vertical) >= 0.42) best = cand;
      }
    }
    return best;
  }

  /** Candidate lines as {offset at centre, slope}. Vertical lines: x = a + k (y - h/2). Horizontal: y = b + m (x - w/2). */
  static double[][] lines(boolean[] e, int w, int h, boolean vertical) {
    int len = vertical ? w : h; // number of offsets
    int span = vertical ? h : w; // length along the line
    int from = (int) (span * 0.06), to = (int) (span * 0.94);
    double mid = span / 2.0;
    int[] bestV = new int[len];
    double[] bestK = new double[len];
    for (double k : SLOPES) {
      for (int a = 0; a < len; a++) {
        int c = 0;
        for (int s = from; s < to; s += 2) {
          int p = (int) Math.round(a + k * (s - mid));
          if (p < 1 || p >= len - 1) continue;
          if (vertical) {
            int i = s * w + p;
            if (e[i] || e[i - 1] || e[i + 1]) c++;
          } else {
            int i = p * w + s;
            if (e[i] || e[i - w] || e[i + w]) c++;
          }
        }
        if (c > bestV[a]) {
          bestV[a] = c;
          bestK[a] = k;
        }
      }
    }
    // keep the strongest few in each half, a little apart from each other
    int samples = (to - from) / 2;
    int sup = Math.max(3, (int) (len * 0.035));
    double[][] res = new double[MAX_CAND * 2][];
    int count = 0;
    for (int half = 0; half < 2; half++) {
      boolean[] used = new boolean[len];
      int lo = half == 0 ? 0 : (int) (len * 0.38), hi = half == 0 ? (int) (len * 0.62) : len;
      for (int pick = 0; pick < MAX_CAND; pick++) {
        int bi = -1;
        for (int a = lo; a < hi; a++) if (!used[a] && (bi < 0 || bestV[a] > bestV[bi])) bi = a;
        if (bi < 0 || bestV[bi] < samples * 0.1) break;
        for (int a = Math.max(0, bi - sup); a <= Math.min(len - 1, bi + sup); a++) used[a] = true;
        res[count++] = new double[] {bi, bestK[bi]};
      }
    }
    double[][] trimmed = new double[count][];
    System.arraycopy(res, 0, trimmed, 0, count);
    return trimmed;
  }

  static double[] cross(double[] v, double[] hz, int w, int h) {
    double a = v[0], k = v[1], b = hz[0], m = hz[1];
    double x = (a + k * (b - m * w / 2.0 - h / 2.0)) / (1 - k * m);
    double y = b + m * (x - w / 2.0);
    return new double[] {x, y};
  }

  static double dist(double[] p, double[] q) {
    return Math.hypot(p[0] - q[0], p[1] - q[1]);
  }

  /** Share of a side, corner to corner, that sits on an edge pixel (one pixel of slack across it). */
  static double seg(boolean[] e, int w, int h, double[] p, double[] q, boolean vertical) {
    double d = dist(p, q);
    int steps = (int) Math.max(4, d);
    int hit = 0, tot = 0;
    for (int s = 0; s <= steps; s++) {
      double f = 0.04 + 0.92 * s / steps; // skip the rounded corners
      int x = (int) Math.round(p[0] + (q[0] - p[0]) * f);
      int y = (int) Math.round(p[1] + (q[1] - p[1]) * f);
      tot++;
      if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1) continue;
      int i = y * w + x;
      if (e[i] || (vertical ? e[i - 1] || e[i + 1] : e[i - w] || e[i + w])) hit++;
    }
    return tot == 0 ? 0 : hit / (double) tot;
  }

  static int[] blur(int[] s, int w, int h) {
    int[] o = new int[w * h];
    for (int y = 0; y < h; y++) {
      for (int x = 0; x < w; x++) {
        int acc = 0, c = 0;
        for (int dy = -1; dy <= 1; dy++) {
          int yy = y + dy;
          if (yy < 0 || yy >= h) continue;
          for (int dx = -1; dx <= 1; dx++) {
            int xx = x + dx;
            if (xx < 0 || xx >= w) continue;
            acc += s[yy * w + xx];
            c++;
          }
        }
        o[y * w + x] = acc / c;
      }
    }
    return o;
  }
}
