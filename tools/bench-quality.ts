// Run: npx tsx --tsconfig tools/tsconfig.test.json tools/bench-quality.ts
// Recognition vs frame quality (sharpness / glare measured by FrameQuality.java) on a blur / glare / motion sweep.
import sharp from '../server/node_modules/sharp/lib/index.js';
import { readdirSync, readFileSync } from 'node:fs';
import { cardHash, distance, hamming, CardHash } from '../src/vision/cardHash';
import { pictureVerdict } from '../src/vision/byPicture';
(async () => {
  const refs = readdirSync('/home/claude/opimg').sort();
  const H: CardHash[] = [];
  for (let i = 0; i < refs.length; i += 32) H.push(...(await Promise.all(refs.slice(i, i + 32).map(async (f) => { const { data, info } = await sharp(`/home/claude/opimg/${f}`).removeAlpha().resize(160, 224, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true }); return cardHash(data, info.width, info.height, info.channels); }))));
  const rows = JSON.parse(readFileSync('/home/claude/bench/q_rows.json', 'utf8'));
  const met = JSON.parse(readFileSync('/home/claude/bench/q_metrics.json', 'utf8'));
  const out: any[] = [];
  for (const r of rows) {
    const { data, info } = await sharp(`/home/claude/bench/${r.photo}`).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const q = cardHash(data, info.width, info.height, info.channels);
    const d = H.map((h) => distance(q, h));
    const hits = d.map((x, i) => ({ g: 'op', i, d: x })).sort((a, b) => a.d - b.d).slice(0, 12);
    const v = pictureVerdict(hits);
    const want = refs.indexOf(r.truth);
    const ok = v.use && (v.group.some((h) => h.i === want) || hamming(H[want].bits, H[v.group[0].i].bits) <= 12);
    const wrong = v.use && !ok;
    out.push({ ...r, sharp: met[r.photo][0], glare: met[r.photo][1], ok, wrong, used: v.use, d0: hits[0].d });
  }
  const group = (k: string, l: number) => out.filter((o) => o.kind === k && o.level === l);
  const pct = (a: any[], f: (o: any) => boolean) => `${((100 * a.filter(f).length) / a.length).toFixed(0)}%`;
  const med = (a: number[]) => a.sort((x, y) => x - y)[a.length >> 1];
  for (const [k, ls] of [['blur', [0.5, 1.5, 3, 5, 8]], ['motion', [9, 21, 35]], ['glare', [60, 120, 200, 300]]] as const)
    for (const l of ls) { const g = group(k, l); console.log(`${k.padEnd(6)} ${String(l).padStart(4)}: recognised ${pct(g, (o) => o.ok).padStart(4)} wrong ${pct(g, (o) => o.wrong).padStart(3)} | median sharp ${med(g.map((o) => o.sharp)).toFixed(0).padStart(5)} glare ${(100 * med(g.map((o) => o.glare))).toFixed(1)}%`); }
  // by measured sharpness / glare bands
  console.log('\nby measured sharpness:');
  for (const [lo, hi] of [[0, 20], [20, 40], [40, 80], [80, 150], [150, 1e9]]) { const g = out.filter((o) => o.sharp >= lo && o.sharp < hi && o.kind !== 'glare'); if (g.length) console.log(`  ${lo}-${hi === 1e9 ? '∞' : hi}: n=${g.length} recognised ${pct(g, (o) => o.ok)} wrong ${pct(g, (o) => o.wrong)}`); }
  console.log('by measured glare:');
  for (const [lo, hi] of [[0, 0.02], [0.02, 0.06], [0.06, 0.12], [0.12, 0.2], [0.2, 1]]) { const g = out.filter((o) => o.glare >= lo && o.glare < hi && o.kind === 'glare'); if (g.length) console.log(`  ${(lo * 100).toFixed(0)}-${(hi * 100).toFixed(0)}%: n=${g.length} recognised ${pct(g, (o) => o.ok)} wrong ${pct(g, (o) => o.wrong)}`); }
})();
