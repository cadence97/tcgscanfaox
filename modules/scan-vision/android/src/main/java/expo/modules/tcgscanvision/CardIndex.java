package expo.modules.tcgscanvision;

import java.io.DataInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.BufferedInputStream;
import java.io.IOException;
import java.util.zip.GZIPInputStream;

/**
 * A game's picture database on the phone: one CardHash per card image, built by
 * server/build-image-index.ts and downloaded once (then weekly).
 *
 * File (optionally gzipped): "DSIX" magic, int version=1, int count, then count records of
 * 32 bytes bits (8 little-endian ints) + 72 bytes colour. Record i belongs to line i of
 * the matching .ids.txt (kept on the JS side).
 *
 * Matching is a straight scan: popcount over 4 longs per card + colour for the close ones.
 * ~130k cards (all four games) takes a few milliseconds.
 */
public final class CardIndex {
  public final long[] bits; // 4 longs per card
  public final byte[] color; // 72 per card
  public final int count;

  public static final double COLOR_W = 0.004; // keep equal to COLOR_W in cardHash.ts
  public static final int REC = 32 + CardHash.COLOR_LEN;

  private CardIndex(long[] bits, byte[] color, int count) {
    this.bits = bits;
    this.color = color;
    this.count = count;
  }

  public static CardIndex load(File f) throws IOException {
    java.io.InputStream raw = new BufferedInputStream(new FileInputStream(f), 1 << 16);
    raw.mark(4);
    int b0 = raw.read(), b1 = raw.read();
    raw.reset();
    java.io.InputStream in = (b0 == 0x1f && b1 == 0x8b) ? new GZIPInputStream(raw, 1 << 16) : raw;
    try (DataInputStream d = new DataInputStream(new BufferedInputStream(in, 1 << 16))) {
      byte[] magic = new byte[4];
      d.readFully(magic);
      if (magic[0] != 'D' || magic[1] != 'S' || magic[2] != 'I' || magic[3] != 'X') throw new IOException("not a TCGScanFaox index");
      int version = Integer.reverseBytes(d.readInt());
      if (version != 1) throw new IOException("index version " + version);
      int n = Integer.reverseBytes(d.readInt());
      long[] bits = new long[n * 4];
      byte[] color = new byte[n * CardHash.COLOR_LEN];
      byte[] rec = new byte[REC];
      for (int i = 0; i < n; i++) {
        d.readFully(rec);
        for (int k = 0; k < 4; k++) {
          long lo = le32(rec, k * 8) & 0xffffffffL;
          long hi = le32(rec, k * 8 + 4) & 0xffffffffL;
          bits[i * 4 + k] = lo | (hi << 32);
        }
        System.arraycopy(rec, 32, color, i * CardHash.COLOR_LEN, CardHash.COLOR_LEN);
      }
      return new CardIndex(bits, color, n);
    }
  }

  private static int le32(byte[] b, int o) {
    return (b[o] & 255) | ((b[o + 1] & 255) << 8) | ((b[o + 2] & 255) << 16) | ((b[o + 3] & 255) << 24);
  }

  /** query: the 80 numbers CardHash.fromPixels returns. Returns the k best as [index, distance] pairs. */
  public double[] best(double[] query, int k) {
    long[] q = new long[4];
    for (int i = 0; i < 4; i++) q[i] = ((long) query[i * 2] & 0xffffffffL) | (((long) query[i * 2 + 1] & 0xffffffffL) << 32);
    int[] topI = new int[k];
    double[] topD = new double[k];
    java.util.Arrays.fill(topI, -1);
    java.util.Arrays.fill(topD, 9);
    // pass 1: bits only, keep 4k; pass 2: add colour
    int wide = Math.min(count, k * 4);
    int[] candI = new int[wide];
    int[] candH = new int[wide];
    java.util.Arrays.fill(candH, 999);
    int worst = 0;
    for (int i = 0; i < count; i++) {
      int o = i * 4;
      int h = Long.bitCount(bits[o] ^ q[0]) + Long.bitCount(bits[o + 1] ^ q[1]) + Long.bitCount(bits[o + 2] ^ q[2]) + Long.bitCount(bits[o + 3] ^ q[3]);
      if (h < candH[worst]) {
        candH[worst] = h;
        candI[worst] = i;
        worst = 0;
        for (int j = 1; j < wide; j++) if (candH[j] > candH[worst]) worst = j;
      }
    }
    for (int j = 0; j < wide; j++) {
      if (candH[j] >= 999) continue;
      int i = candI[j];
      double cd = 0;
      for (int c = 0; c < CardHash.COLOR_LEN; c++) cd += Math.abs(color[i * CardHash.COLOR_LEN + c] - query[8 + c]);
      double d = candH[j] / 256.0 + COLOR_W * cd / CardHash.COLOR_LEN;
      int w = 0;
      for (int t = 1; t < k; t++) if (topD[t] > topD[w]) w = t;
      if (d < topD[w]) {
        topD[w] = d;
        topI[w] = i;
      }
    }
    // sort ascending
    Integer[] ord = new Integer[k];
    for (int t = 0; t < k; t++) ord[t] = t;
    java.util.Arrays.sort(ord, (a, b) -> Double.compare(topD[a], topD[b]));
    double[] out = new double[k * 2];
    for (int t = 0; t < k; t++) {
      out[t * 2] = topI[ord[t]];
      out[t * 2 + 1] = topD[ord[t]];
    }
    return out;
  }
}
