#!/usr/bin/env node
/**
 * Builds TCGScanFaox's extra price feed from MTGJSON (free, updated daily).
 *
 *   node server/build-prices.mjs [outDir]
 *
 * Downloads AllIdentifiers (uuid -> scryfallId) and AllPricesToday, then writes
 * 256 shards: <outDir>/00.json … ff.json, keyed by Scryfall id:
 *   { "<scryfallId>": { "ck": [12.99, 24.99], "ckb": [7.5, 14], "cs": [...], "mp": [...] } }
 * plus meta.json. Host the folder anywhere static (the GitHub Action in
 * .github/workflows/prices.yml publishes it to GitHub Pages for free) and paste
 * the URL into TCGScanFaox → Sanctum → Prices from → Price feed URL.
 *
 * Streams both files, so it runs fine on a free GitHub runner.
 */
import { createWriteStream, mkdirSync, writeFileSync } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { createGunzip } from 'node:zlib';
import StreamJson from 'stream-json';
import Pick from 'stream-json/filters/Pick.js';
import StreamObject from 'stream-json/streamers/StreamObject.js';

const OUT = process.argv[2] ?? 'prices-out';
const API = process.env.MTGJSON_API ?? 'https://mtgjson.com/api/v5';

async function eachEntry(file, onEntry) {
  const res = await fetch(`${API}/${file}`);
  if (!res.ok) throw new Error(`${file}: ${res.status}`);
  await pipeline(
    Readable.fromWeb(res.body),
    createGunzip(),
    StreamJson.parser(),
    Pick.pick({ filter: 'data' }),
    StreamObject.streamObject(),
    async function* (src) {
      for await (const { key, value } of src) onEntry(key, value);
    }
  );
}

const latest = (byDate) => {
  if (!byDate) return null;
  const days = Object.keys(byDate).sort();
  return days.length ? +byDate[days[days.length - 1]] : null;
};
const pair = (list) => {
  if (!list) return null;
  const n = latest(list.normal);
  const f = latest(list.foil) ?? latest(list.etched);
  return n == null && f == null ? null : [n, f];
};

console.log('1/3 mapping MTGJSON uuids to Scryfall ids…');
const scry = new Map();
await eachEntry('AllIdentifiers.json.gz', (uuid, card) => {
  const id = card?.identifiers?.scryfallId;
  if (id) scry.set(uuid, id);
});
console.log(`   ${scry.size} prints`);

console.log('2/3 reading today’s prices…');
const shards = {};
let priced = 0;
await eachEntry('AllPricesToday.json.gz', (uuid, fmt) => {
  const id = scry.get(uuid);
  const p = fmt?.paper;
  if (!id || !p) return;
  const row = {};
  const ck = pair(p.cardkingdom?.retail);
  const ckb = pair(p.cardkingdom?.buylist);
  const cs = pair(p.cardsphere?.retail);
  const mp = pair(p.manapool?.retail);
  if (ck) row.ck = ck;
  if (ckb) row.ckb = ckb;
  if (cs) row.cs = cs;
  if (mp) row.mp = mp;
  if (!Object.keys(row).length) return;
  (shards[id.slice(0, 2)] ??= {})[id] = row;
  priced++;
});

console.log(`3/3 writing ${Object.keys(shards).length} shards for ${priced} cards → ${OUT}/`);
mkdirSync(OUT, { recursive: true });
for (let i = 0; i < 256; i++) {
  const k = i.toString(16).padStart(2, '0');
  writeFileSync(`${OUT}/${k}.json`, JSON.stringify(shards[k] ?? {}));
}
writeFileSync(`${OUT}/meta.json`, JSON.stringify({ updated: new Date().toISOString(), cards: priced, sources: ['ck', 'ckb', 'cs', 'mp'] }));
// GitHub Pages + CORS: static files are served with Access-Control-Allow-Origin: *
writeFileSync(`${OUT}/.nojekyll`, '');
console.log('done');
