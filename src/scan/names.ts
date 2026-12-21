import AsyncStorage from '@react-native-async-storage/async-storage';
import { norm } from './parse';

/**
 * Every Magic card name, kept on the phone (about 35k names, ~700 KB), so a title read
 * from the camera turns into a card name instantly, with no network wait. It tolerates
 * OCR slips ("Llghtning Bo1t" → "Lightning Bolt"). Refreshed weekly in the background.
 */
const KEY = 'tcgscanfaox-card-names-v1';
const WEEK = 7 * 24 * 3600 * 1000;

let exact = new Map<string, string>(); // normalised name or face → full card name
let byLen: [string, string][][] = []; // normalised length → [key, name][]
let loading: Promise<void> | null = null;
let fetcher: (path: string) => Promise<any> = async () => {
  throw new Error('no fetcher');
};
export const setNameFetcher = (f: (path: string) => Promise<any>) => (fetcher = f);

export function buildIndex(names: string[]) {
  exact = new Map();
  byLen = [];
  const add = (k: string, full: string) => {
    if (!k) return;
    if (!exact.has(k)) exact.set(k, full);
    (byLen[k.length] ??= []).push([k, full]);
  };
  for (const n of names) {
    add(norm(n), n);
    if (n.includes(' // ')) for (const face of n.split(' // ')) add(norm(face), n);
  }
}

export const namesReady = () => exact.size > 0;

/** Load from the phone, fetch if missing or old. Safe to call often. */
export function loadNames(): Promise<void> {
  if (loading) return loading;
  loading = (async () => {
    let stale = true;
    try {
      const raw = await AsyncStorage.getItem(KEY);
      if (raw) {
        const saved = JSON.parse(raw) as { t: number; names: string[] };
        if (saved.names?.length > 1000) {
          buildIndex(saved.names);
          stale = Date.now() - saved.t > WEEK;
        }
      }
    } catch {}
    if (!stale) return;
    try {
      const r = await fetcher('/catalog/card-names');
      const names: string[] = r?.data ?? [];
      if (names.length > 1000) {
        buildIndex(names);
        AsyncStorage.setItem(KEY, JSON.stringify({ t: Date.now(), names })).catch(() => {});
      }
    } catch {
      loading = null; // offline: try again next time
    }
  })();
  return loading;
}

/** Levenshtein distance with an early exit once it can't beat `cap`. */
function lev(a: string, b: string, cap: number): number {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > cap) return cap + 1;
  let prev = new Array(n + 1);
  let cur = new Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    cur[0] = i;
    let rowMin = i;
    const ai = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j++) {
      const c = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ai === b.charCodeAt(j - 1) ? 0 : 1));
      cur[j] = c;
      if (c < rowMin) rowMin = c;
    }
    if (rowMin > cap) return cap + 1;
    [prev, cur] = [cur, prev];
  }
  return prev[n];
}

export interface NameHit {
  name: string;
  /** 0..1, 1 = exact */
  score: number;
}

/** Best card name for an OCR'd title, or null when nothing is close enough. */
export function matchName(title: string): NameHit | null {
  const k = norm(title);
  if (k.length < 3 || !exact.size) return null;
  const hit = exact.get(k);
  if (hit) return { name: hit, score: 1 };
  // allow about one slip per 5 letters
  const cap = Math.max(1, Math.round(k.length * 0.22));
  let best: string | null = null;
  let bestD = cap + 1;
  const k0 = k.charCodeAt(0);
  const k1 = k.charCodeAt(1);
  const k2 = k.charCodeAt(2);
  for (let L = Math.max(1, k.length - cap); L <= k.length + cap; L++) {
    const bucket = byLen[L];
    if (!bucket) continue;
    for (const [key, name] of bucket) {
      // cheap pre-check: OCR rarely garbles all of the first three letters at once
      if (key.charCodeAt(0) !== k0 && key.charCodeAt(1) !== k1 && key.charCodeAt(2) !== k2) continue;
      const d = lev(k, key, Math.min(cap, bestD - 1));
      if (d < bestD) {
        bestD = d;
        best = name;
        if (d === 1) break;
      }
    }
  }
  if (!best) {
    // OCR sometimes runs the type line or mana cost into the title: try the longest prefix that is a name
    for (let cut = k.length - 1; cut >= Math.max(5, Math.round(k.length * 0.55)); cut--) {
      const p = exact.get(k.slice(0, cut));
      if (p) return { name: p, score: 0.8 };
    }
    return null;
  }
  return { name: best, score: 1 - bestD / Math.max(k.length, 1) };
}
