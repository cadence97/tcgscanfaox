import { Directory, File, Paths } from 'expo-file-system';
import { indexCounts, loadIndex } from '../../modules/scan-vision';
import type { Game } from '../games/types';

/**
 * The picture database on the phone: one fingerprint per card image of every game,
 * built by server/build-image-index.ts and hosted next to the price feed (same URL).
 *
 *   <feed>/index/<game>.bin.gz   fingerprints (loaded into native memory)
 *   <feed>/index/<game>.ids.txt  which card each fingerprint is
 *
 * Downloaded on first use (about 13 MB for all four games), refreshed weekly, kept between
 * runs. Matching happens in native code inside every camera look; this file only turns
 * the matched row numbers back into card ids.
 */
export const DB_GAMES: Game[] = ['mtg', 'pokemon', 'onepiece', 'riftbound'];
const WEEK = 7 * 24 * 3600_000;

const ids: Partial<Record<Game, string[]>> = {};
let loading: Promise<Record<string, number>> | null = null;
let status: Partial<Record<Game, number>> = {};

export const pictureDbReady = () => Object.values(status).some((n) => (n ?? 0) > 0);
export const pictureDbStatus = () => ({ ...status });

/** Card id for a matched row ("mtg" row 1234 → Scryfall id). Double-faced backs end in "#1". */
/** tests: pretend a database is loaded */
export const __setIds = (game: Game, list: string[]) => ((ids[game] = list), (status[game] = list.length));

export const idFor = (game: string, row: number): string | null => ids[game as Game]?.[row] ?? null;

async function ensureGame(dir: Directory, base: string, game: Game, force: boolean): Promise<number> {
  const bin = new File(dir, `${game}.bin.gz`);
  const list = new File(dir, `${game}.ids.txt`);
  const age = bin.exists ? Date.now() - (bin.modificationTime ?? 0) : Infinity;
  if (base && (force || age > WEEK || !list.exists)) {
    try {
      await File.downloadFileAsync(`${base}/index/${game}.ids.txt`, list, { idempotent: true });
      await File.downloadFileAsync(`${base}/index/${game}.bin.gz`, bin, { idempotent: true });
    } catch {
      // offline or not built yet: keep whatever copy we already have
    }
  }
  if (!bin.exists || !list.exists) return 0;
  const lines = (await list.text()).split('\n').filter(Boolean).map((l) => l.split('\t')[0]);
  const n = await loadIndex(game, bin.uri);
  if (n !== lines.length) return 0; // half-downloaded pair: ignore until the next refresh
  ids[game] = lines;
  return n;
}

/** Load every game's database (download if missing or a week old). Safe to call often. */
export function loadPictureDb(feedUrl: string, force = false): Promise<Record<string, number>> {
  if (loading && !force) return loading;
  loading = (async () => {
    const base = feedUrl.trim().replace(/\/$/, '');
    const dir = new Directory(Paths.document, 'tcgscanfaox-pictures');
    try {
      if (!dir.exists) dir.create({ intermediates: true });
    } catch {}
    for (const g of DB_GAMES) {
      try {
        status[g] = await ensureGame(dir, base, g, force);
      } catch {
        status[g] = 0;
      }
    }
    return { ...status, ...indexCounts() };
  })();
  return loading;
}
