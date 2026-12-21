/**
 * Small JSON fetcher for the non-Scryfall card databases: timeout, polite spacing per host,
 * and an in-memory cache so holding the same card in view costs nothing.
 */
const cache = new Map<string, { at: number; v: any }>();
const lastByHost = new Map<string, number>();
const TTL = 6 * 3600_000;

/** swappable for tests */
let fetcher: (url: string) => Promise<any> = realGet;
export const __setHttp = (f: (url: string) => Promise<any>) => {
  fetcher = f;
  cache.clear();
};

async function realGet(url: string): Promise<any> {
  const host = url.split('/')[2] ?? '';
  const wait = Math.max(0, (lastByHost.get(host) ?? 0) + 120 - Date.now());
  if (wait) await new Promise((r) => setTimeout(r, wait));
  lastByHost.set(host, Date.now());
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 9000);
  try {
    const res = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': 'TCGScanFaox/1.0' }, signal: ctrl.signal });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`${host} ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

export async function getJson(url: string): Promise<any> {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < TTL) return hit.v;
  const v = await fetcher(url);
  cache.set(url, { at: Date.now(), v });
  if (cache.size > 800) cache.delete(cache.keys().next().value as string);
  return v;
}

export const num = (v: any): number | null => {
  const n = typeof v === 'number' ? v : parseFloat(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};
