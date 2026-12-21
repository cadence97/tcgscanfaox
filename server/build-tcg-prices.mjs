#!/usr/bin/env node
/**
 * Builds TCGScanFaox's multi-game price feed from TCGCSV (free daily mirror of TCGplayer's
 * prices, updated around 20:00 UTC).
 *
 *   node server/build-tcg-prices.mjs [outDir]
 *
 * Writes:
 *   <outDir>/tcg/00.json … ff.json   { "<productId>": { n, f, h, r, e } }   (USD market price)
 *   <outDir>/fx.json                 { usdNzd, day }
 *   <outDir>/tcg/meta.json           counts per game
 *
 * n normal, f foil, h holofoil, r reverse holofoil, e 1st edition (highest of its subtypes).
 * Shard = productId % 256 in hex. Runs alongside build-prices.mjs in the same GitHub Pages
 * site, so one feed URL in Sanctum covers every game.
 *
 * TCGCSV asks for polite use: requests are sequential with a short pause.
 */
import { mkdirSync, writeFileSync } from 'node:fs';

const OUT = process.argv[2] ?? 'prices-out';
const BASE = 'https://tcgcsv.com/tcgplayer';
// TCGplayer category ids: https://tcgcsv.com/tcgplayer/categories
const GAMES = { pokemon: 3, pokemonJapan: 85, onepiece: 68, riftbound: 89 };
const UA = { 'User-Agent': 'TCGScanFaox price feed (github.com/cadence97/tcgscanfaox)' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: UA });
      if (r.ok) return await r.json();
      if (r.status === 404) return null;
    } catch {}
    await sleep(1500 * (i + 1));
  }
  throw new Error(`failed: ${url}`);
}

/** TCGplayer subTypeName → our short key */
export function keyOf(sub) {
  const s = String(sub ?? '').toLowerCase();
  if (s.includes('1st')) return 'e';
  if (s.includes('reverse')) return 'r';
  if (s.includes('holo')) return 'h';
  if (s.includes('foil')) return 'f';
  return 'n';
}

const shards = Array.from({ length: 256 }, () => ({}));
const meta = {};

for (const [game, cat] of Object.entries(GAMES)) {
  const groups = (await get(`${BASE}/${cat}/groups`))?.results ?? [];
  let n = 0;
  for (const g of groups) {
    await sleep(120);
    const rows = (await get(`${BASE}/${cat}/${g.groupId}/prices`))?.results ?? [];
    for (const p of rows) {
      const price = p.marketPrice ?? p.midPrice ?? p.lowPrice;
      if (price == null) continue;
      const k = keyOf(p.subTypeName);
      const row = (shards[p.productId % 256][p.productId] ??= {});
      row[k] = Math.max(row[k] ?? 0, Math.round(price * 100) / 100);
      n++;
    }
  }
  meta[game] = { category: cat, groups: groups.length, prices: n };
  console.log(`${game}: ${groups.length} sets, ${n} prices`);
}

mkdirSync(`${OUT}/tcg`, { recursive: true });
shards.forEach((data, i) => writeFileSync(`${OUT}/tcg/${i.toString(16).padStart(2, '0')}.json`, JSON.stringify(data)));
writeFileSync(`${OUT}/tcg/meta.json`, JSON.stringify({ built: new Date().toISOString(), games: meta }));

// USD → NZD (European Central Bank rates via Frankfurter)
try {
  const fx = await get('https://api.frankfurter.app/latest?from=USD&to=NZD');
  writeFileSync(`${OUT}/fx.json`, JSON.stringify({ usdNzd: fx.rates.NZD, day: fx.date }));
  console.log(`USD→NZD ${fx.rates.NZD} (${fx.date})`);
} catch (e) {
  console.log('fx skipped:', e.message);
}
