#!/usr/bin/env -S npx tsx
/**
 * Builds TCGScanFaox's picture database: a CardHash (src/vision/cardHash.ts) for every card
 * image of all four games, so the phone can recognise a card by its picture.
 *
 *   npx tsx server/build-image-index.ts [outDir] [--only mtg,pokemon,onepiece,riftbound] [--limit N]
 *
 * Writes, per game:
 *   <outDir>/index/<game>.bin.gz   "DSIX", v1, count, then 104-byte records
 *   <outDir>/index/<game>.ids.txt  one line per record: "<card id>\t<image key>"
 *   <outDir>/index/meta.json       counts and build time per game
 *
 * Card ids (what the phone looks the card up by):
 *   mtg        Scryfall id (back faces of double-faced cards: "<id>#1")
 *   pokemon    TCGdex id ("sv03-223")
 *   onepiece   OPTCG image id ("OP05-119_p2")
 *   riftbound  Riftcodex id
 *
 * Incremental: set PREV_INDEX_URL to the live site (e.g. https://cadence97.github.io/tcgscanfaox)
 * and only new or changed images are downloaded; everything else is copied over. The first
 * full build downloads ~130k small images (about 1.5 GB) and takes a while; later runs only
 * fetch each week's new cards.
 */
import sharp from 'sharp';
import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync, gunzipSync, createGunzip } from 'node:zlib';
import { Readable } from 'node:stream';
import { createInterface } from 'node:readline';
import { cardHash, RECORD, writeRecord } from '../src/vision/cardHash';

type Game = 'mtg' | 'pokemon' | 'onepiece' | 'riftbound';
interface Src {
  id: string;
  url: string;
  /** landscape cards (Riftbound battlefields, MTG battles) are turned upright */
  rotate?: boolean;
}

const args = process.argv.slice(2);
const OUT = args.find((a) => !a.startsWith('--')) ?? 'prices-out';
const ONLY = (args[args.indexOf('--only') + 1] && args.includes('--only') ? args[args.indexOf('--only') + 1].split(',') : ['mtg', 'pokemon', 'onepiece', 'riftbound']) as Game[];
const LIMIT = args.includes('--limit') ? parseInt(args[args.indexOf('--limit') + 1], 10) : Infinity;
const PREV = process.env.PREV_INDEX_URL?.replace(/\/$/, '');
const UA = { 'User-Agent': 'TCGScanFaox image index (github.com/cadence97/tcgscanfaox)', Accept: '*/*' };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function get(url: string, kind: 'json' | 'buf' = 'json', tries = 4): Promise<any> {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: UA });
      if (r.status === 404) return null;
      if (r.ok) return kind === 'json' ? await r.json() : Buffer.from(await r.arrayBuffer());
      if (r.status === 429) await sleep(5000);
    } catch {}
    await sleep(1000 * (i + 1));
  }
  throw new Error(`failed: ${url}`);
}

// ------------------------------------------------------------------ sources
/**
 * Every card in a Scryfall bulk file. Scryfall serves either one big JSON array
 * (`download_uri`, older) or gzipped JSON Lines (`jsonl_download_uri`, current); JSON Lines
 * is streamed a line at a time so the ~500 MB file never sits in memory whole.
 */
export async function* scryfallBulk(bulk: any): AsyncGenerator<any> {
  const url: string | undefined = bulk?.jsonl_download_uri ?? bulk?.download_uri;
  if (!url) throw new Error(`Scryfall bulk-data has no download link: ${JSON.stringify(bulk).slice(0, 300)}`);
  const res = await fetch(url, { headers: UA });
  if (!res.ok || !res.body) throw new Error(`${url}: ${res.status}`);
  if (!/\.jsonl(\.gz)?$/.test(url)) {
    for (const c of (await res.json()) as any[]) yield c;
    return;
  }
  yield* jsonLines(Readable.fromWeb(res.body as any), url.endsWith('.gz'));
}

/** Parse a (gzipped) JSON Lines stream. */
export async function* jsonLines(src: NodeJS.ReadableStream, gz: boolean): AsyncGenerator<any> {
  const lines = createInterface({ input: gz ? src.pipe(createGunzip()) : src, crlfDelay: Infinity });
  for await (const line of lines) {
    const t = line.trim();
    if (t && t !== '[' && t !== ']') yield JSON.parse(t.replace(/,$/, ''));
  }
}

async function mtgSources(): Promise<Src[]> {
  const bulk = await get('https://api.scryfall.com/bulk-data/default-cards');
  console.log('  mtg: downloading Scryfall default cards…');
  const out: Src[] = [];
  for await (const c of scryfallBulk(bulk)) {
    if (c.digital || !(c.games ?? []).includes('paper') || c.layout === 'art_series') continue;
    // Battles are printed sideways: turn them upright like the other landscape cards
    const sideways = c.layout === 'battle' || /\bBattle\b/.test(c.type_line ?? '');
    if (c.image_uris?.small) out.push({ id: c.id, url: c.image_uris.small, rotate: sideways });
    else if (c.card_faces?.[0]?.image_uris?.small) {
      out.push({ id: c.id, url: c.card_faces[0].image_uris.small });
      if (c.card_faces[1]?.image_uris?.small) out.push({ id: `${c.id}#1`, url: c.card_faces[1].image_uris.small });
    }
  }
  return out;
}

async function pokemonSources(): Promise<Src[]> {
  const list: any[] = (await get('https://api.tcgdex.net/v2/en/cards')) ?? [];
  return list.filter((c) => c.image).map((c) => ({ id: c.id, url: `${c.image}/low.png` }));
}

async function onePieceSources(): Promise<Src[]> {
  const out: Src[] = [];
  const seen = new Set<string>();
  for (const e of ['allSetCards', 'allSTCards', 'allPromoCards']) {
    const list: any[] = (await get(`https://optcgapi.com/api/${e}/`).catch(() => null)) ?? [];
    for (const c of list) {
      if (!c.card_image || seen.has(c.card_image)) continue;
      seen.add(c.card_image);
      out.push({ id: c.card_image_id ?? c.card_set_id, url: c.card_image });
    }
  }
  return out;
}

async function riftboundSources(): Promise<Src[]> {
  const out: Src[] = [];
  for (let page = 1; page < 200; page++) {
    const r = await get(`https://api.riftcodex.com/cards?page=${page}&size=100`);
    for (const c of r?.items ?? []) if (c.media?.image_url) out.push({ id: c.id, url: c.media.image_url, rotate: c.orientation === 'landscape' });
    if (!r || page >= (r.pages ?? 0)) break;
  }
  return out;
}

const SOURCES: Record<Game, () => Promise<Src[]>> = { mtg: mtgSources, pokemon: pokemonSources, onepiece: onePieceSources, riftbound: riftboundSources };

// ------------------------------------------------------------------ previous build (incremental)
async function previous(game: Game): Promise<Map<string, Buffer>> {
  const m = new Map<string, Buffer>();
  if (!PREV) return m;
  try {
    const ids: string = await (await fetch(`${PREV}/index/${game}.ids.txt`)).text();
    const bin = gunzipSync(Buffer.from(await (await fetch(`${PREV}/index/${game}.bin.gz`)).arrayBuffer()));
    const lines = ids.split('\n').filter(Boolean);
    if (bin.toString('latin1', 0, 4) !== 'DSIX' || bin.readInt32LE(8) !== lines.length) return m;
    lines.forEach((l, i) => m.set(l, bin.subarray(12 + i * RECORD, 12 + (i + 1) * RECORD)));
    console.log(`  ${game}: ${m.size} fingerprints reused from the previous build`);
  } catch {}
  return m;
}

/** Image key: the URL minus host noise, so a re-uploaded image (new ?timestamp) is re-hashed. */
const keyOf = (url: string) => {
  let h = 0;
  for (let i = 0; i < url.length; i++) h = (h * 31 + url.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
};

async function hashImage(s: Src): Promise<Buffer | null> {
  const buf = await get(s.url, 'buf').catch(() => null);
  if (!buf) return null;
  let img = sharp(buf).removeAlpha();
  if (s.rotate) img = img.rotate(90);
  const { data, info } = await img.resize(160, 224, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true });
  const rec = Buffer.alloc(RECORD);
  writeRecord(cardHash(data, info.width, info.height, info.channels), rec, 0);
  return rec;
}

// ------------------------------------------------------------------ build
if (process.argv[1] && /build-image-index/.test(process.argv[1])) await main();

async function main() {
mkdirSync(`${OUT}/index`, { recursive: true });
const meta: Record<string, any> = {};
for (const game of ONLY) {
  const t0 = Date.now();
  let srcs = await SOURCES[game]();
  if (srcs.length > LIMIT) srcs = srcs.slice(0, LIMIT);
  const prev = await previous(game);
  const lines: string[] = [];
  const recs: Buffer[] = [];
  let fetched = 0, failed = 0;
  const todo = srcs.map((s) => ({ s, line: `${s.id}\t${keyOf(s.url)}` }));
  const queue = todo.filter((t) => !prev.has(t.line));
  const fresh = new Map<string, Buffer>();
  console.log(`  ${game}: ${srcs.length} images, ${queue.length} to fetch`);
  let next = 0;
  await Promise.all(
    Array.from({ length: 16 }, async () => {
      while (next < queue.length) {
        const t = queue[next++];
        const r = await hashImage(t.s).catch(() => null);
        if (r) fresh.set(t.line, r), fetched++;
        else failed++;
        if ((fetched + failed) % 2000 === 0) console.log(`    ${fetched + failed}/${queue.length}`);
      }
    })
  );
  for (const t of todo) {
    const r = prev.get(t.line) ?? fresh.get(t.line);
    if (!r) continue;
    lines.push(t.line);
    recs.push(r);
  }
  const head = Buffer.alloc(12);
  head.write('DSIX', 0, 'latin1');
  head.writeInt32LE(1, 4);
  head.writeInt32LE(recs.length, 8);
  writeFileSync(`${OUT}/index/${game}.bin.gz`, gzipSync(Buffer.concat([head, ...recs]), { level: 9 }));
  writeFileSync(`${OUT}/index/${game}.ids.txt`, lines.join('\n') + '\n');
  meta[game] = { count: recs.length, fetched, failed, built: new Date().toISOString(), seconds: Math.round((Date.now() - t0) / 1000) };
  console.log(`  ${game}: ${recs.length} fingerprints (${fetched} new, ${failed} failed) in ${meta[game].seconds}s`);
}
writeFileSync(`${OUT}/index/meta.json`, JSON.stringify({ version: 1, games: meta }));
}
