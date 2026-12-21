/**
 * CardHash v1: a picture fingerprint of a whole trading card.
 *
 * This is how TCGScanFaox recognises a card by its picture (the way ManaBox, Grimoria, CollX
 * and Collectr do), instead of only reading its text: every card image of all four games
 * is fingerprinted once (server/build-image-index.ts), the phone fingerprints the card in
 * the camera the same way, and the closest fingerprints are the card.
 *
 * Two parts, both from the card shrunk to 32 x 44 (a little inset, so the table and the
 * rounded corners never count):
 *   1. bits:  256-bit perceptual hash: the 16 x 16 lowest frequencies of the brightness
 *             (2D DCT), each above/below their median. Survives blur, exposure, JPEG and
 *             small tilts; differs for different artwork, frames and layouts.
 *   2. color: 4 x 6 grid of brightness + red-green + yellow-blue, with the overall cast
 *             and exposure taken out. Tells apart printings whose shapes match but whose
 *             colours don't (parallels, gold/silver SPs, alt colourways).
 *
 * IMPORTANT: modules/scan-vision/.../CardHash.java is the same algorithm for the
 * phone. Change both together; tools/test-cardhash.ts checks they agree.
 */
export const HW = 32;
export const HH = 44;
export const INSET = 0.035;
export const DCT_N = 16;
export const BITS = 256;
export const CW = 4;
export const CH = 6;
export const COLOR_LEN = CW * CH * 3;

export interface CardHash {
  /** 256 bits as 8 unsigned 32-bit words */
  bits: Uint32Array;
  /** 72 signed bytes */
  color: Int8Array;
}

/** Part of the card to fingerprint, as fractions of its width/height. */
export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
export const DEFAULT_BOX: Box = { x0: INSET, y0: INSET, x1: 1 - INSET, y1: 1 - INSET };

/**
 * Second looks, tried when the first isn't confident (scanner/CardHash.java has the same list).
 * In a sleeve the edge finder lands on the sleeve, so the card sits a few % inside what was
 * found; a rushed edge can be off a few % to one side. The database always uses DEFAULT_BOX.
 */
export const RETRY_BOXES: Box[] = [
  { x0: 0.065, y0: 0.06, x1: 0.935, y1: 0.94 },
  { x0: 0.09, y0: 0.08, x1: 0.91, y1: 0.92 },
  { x0: 0.06, y0: 0.035, x1: 0.94, y1: 0.965 },
  { x0: 0.035, y0: 0.06, x1: 0.965, y1: 0.94 },
  { x0: 0.015, y0: 0.035, x1: 0.945, y1: 0.965 },
  { x0: 0.055, y0: 0.035, x1: 0.985, y1: 0.965 },
  { x0: 0.035, y0: 0.015, x1: 0.965, y1: 0.945 },
  { x0: 0.035, y0: 0.055, x1: 0.965, y1: 0.985 },
];

/** Area-average part of the card down to HW x HH RGB. `px` is RGBA or RGB, row-major. */
export function shrink(px: ArrayLike<number>, w: number, h: number, channels = 4, box: Box = DEFAULT_BOX): Float64Array {
  const out = new Float64Array(HW * HH * 3);
  const x0 = w * box.x0, x1 = w * box.x1, y0 = h * box.y0, y1 = h * box.y1;
  const sx = (x1 - x0) / HW, sy = (y1 - y0) / HH;
  for (let gy = 0; gy < HH; gy++) {
    const ya = Math.floor(y0 + gy * sy), yb = Math.max(ya + 1, Math.floor(y0 + (gy + 1) * sy));
    for (let gx = 0; gx < HW; gx++) {
      const xa = Math.floor(x0 + gx * sx), xb = Math.max(xa + 1, Math.floor(x0 + (gx + 1) * sx));
      let r = 0, g = 0, b = 0, n = 0;
      for (let y = ya; y < yb && y < h; y++) {
        let i = (y * w + xa) * channels;
        for (let x = xa; x < xb && x < w; x++, i += channels) {
          r += px[i];
          g += px[i + 1];
          b += px[i + 2];
          n++;
        }
      }
      const o = (gy * HW + gx) * 3;
      n = Math.max(1, n);
      out[o] = r / n;
      out[o + 1] = g / n;
      out[o + 2] = b / n;
    }
  }
  return out;
}

const COS_X: Float64Array = (() => {
  const t = new Float64Array(DCT_N * HW);
  for (let u = 0; u < DCT_N; u++) for (let x = 0; x < HW; x++) t[u * HW + x] = Math.cos((Math.PI * (2 * x + 1) * u) / (2 * HW));
  return t;
})();
const COS_Y: Float64Array = (() => {
  const t = new Float64Array(DCT_N * HH);
  for (let v = 0; v < DCT_N; v++) for (let y = 0; y < HH; y++) t[v * HH + y] = Math.cos((Math.PI * (2 * y + 1) * v) / (2 * HH));
  return t;
})();

export function hashFromSmall(rgb: Float64Array): CardHash {
  // brightness
  const L = new Float64Array(HW * HH);
  for (let i = 0; i < HW * HH; i++) L[i] = 0.2126 * rgb[i * 3] + 0.7152 * rgb[i * 3 + 1] + 0.0722 * rgb[i * 3 + 2];

  // DCT, rows first (HH x DCT_N), then columns (DCT_N x DCT_N)
  const tmp = new Float64Array(HH * DCT_N);
  for (let y = 0; y < HH; y++)
    for (let u = 0; u < DCT_N; u++) {
      let s = 0;
      for (let x = 0; x < HW; x++) s += L[y * HW + x] * COS_X[u * HW + x];
      tmp[y * DCT_N + u] = s;
    }
  const coef = new Float64Array(DCT_N * DCT_N);
  for (let v = 0; v < DCT_N; v++)
    for (let u = 0; u < DCT_N; u++) {
      let s = 0;
      for (let y = 0; y < HH; y++) s += tmp[y * DCT_N + u] * COS_Y[v * HH + y];
      coef[v * DCT_N + u] = s;
    }
  // median of everything but the overall brightness (DC)
  const ac = Array.from(coef.subarray(1)).sort((a, b) => a - b);
  const med = (ac[(ac.length - 1) >> 1] + ac[ac.length >> 1]) / 2;
  const bits = new Uint32Array(BITS / 32);
  for (let i = 1; i < DCT_N * DCT_N; i++) if (coef[i] > med) bits[i >> 5] |= 1 << (i & 31);

  // colour grid
  const cells = new Float64Array(CW * CH * 3);
  const cnt = new Float64Array(CW * CH);
  for (let y = 0; y < HH; y++) {
    const cy = Math.min(CH - 1, Math.floor((y * CH) / HH));
    for (let x = 0; x < HW; x++) {
      const cx = Math.min(CW - 1, Math.floor((x * CW) / HW));
      const c = cy * CW + cx, i = (y * HW + x) * 3;
      const r = rgb[i], g = rgb[i + 1], b = rgb[i + 2];
      cells[c * 3] += L[y * HW + x];
      cells[c * 3 + 1] += r - g;
      cells[c * 3 + 2] += (r + g) / 2 - b;
      cnt[c]++;
    }
  }
  const m = [0, 0, 0];
  for (let c = 0; c < CW * CH; c++) for (let k = 0; k < 3; k++) m[k] += (cells[c * 3 + k] /= cnt[c]) / (CW * CH);
  let sd = 0;
  for (let c = 0; c < CW * CH; c++) sd += (cells[c * 3] - m[0]) ** 2;
  sd = Math.sqrt(sd / (CW * CH)) + 8;
  const color = new Int8Array(COLOR_LEN);
  const clamp = (v: number) => Math.max(-127, Math.min(127, Math.round(v)));
  for (let c = 0; c < CW * CH; c++) {
    color[c * 3] = clamp(((cells[c * 3] - m[0]) / sd) * 40);
    color[c * 3 + 1] = clamp((cells[c * 3 + 1] - m[1]) * 0.75);
    color[c * 3 + 2] = clamp((cells[c * 3 + 2] - m[2]) * 0.75);
  }
  return { bits, color };
}

export const cardHash = (px: ArrayLike<number>, w: number, h: number, channels = 4, box: Box = DEFAULT_BOX) => hashFromSmall(shrink(px, w, h, channels, box));

const pop = (v: number) => {
  v = v - ((v >>> 1) & 0x55555555);
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
};

export function hamming(a: Uint32Array, b: Uint32Array): number {
  let d = 0;
  for (let i = 0; i < a.length; i++) d += pop((a[i] ^ b[i]) >>> 0);
  return d;
}

export function colorDist(a: Int8Array, b: Int8Array): number {
  let d = 0;
  for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i]);
  return d / a.length;
}

/** One number: 0 for the same picture, ~0.5+ for unrelated cards. */
export const COLOR_W = 0.004;
export const distance = (a: CardHash, b: CardHash) => hamming(a.bits, b.bits) / BITS + COLOR_W * colorDist(a.color, b.color);

/** Index file record: 32 bytes of bits + 72 bytes of colour. */
export const RECORD = BITS / 8 + COLOR_LEN;
export function writeRecord(h: CardHash, out: Uint8Array, off: number) {
  for (let i = 0; i < 8; i++) {
    const v = h.bits[i];
    out[off + i * 4] = v & 255;
    out[off + i * 4 + 1] = (v >>> 8) & 255;
    out[off + i * 4 + 2] = (v >>> 16) & 255;
    out[off + i * 4 + 3] = (v >>> 24) & 255;
  }
  for (let i = 0; i < COLOR_LEN; i++) out[off + 32 + i] = h.color[i] & 255;
}
export function readRecord(buf: Uint8Array, off: number): CardHash {
  const bits = new Uint32Array(8);
  for (let i = 0; i < 8; i++) bits[i] = (buf[off + i * 4] | (buf[off + i * 4 + 1] << 8) | (buf[off + i * 4 + 2] << 16) | (buf[off + i * 4 + 3] << 24)) >>> 0;
  const color = new Int8Array(COLOR_LEN);
  for (let i = 0; i < COLOR_LEN; i++) color[i] = (buf[off + 32 + i] << 24) >> 24;
  return { bits, color };
}
