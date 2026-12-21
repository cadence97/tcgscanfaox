// Recognition benchmark: simulated camera crops vs a folder of reference card images.
// Run: npx tsx tools/bench-cardhash.ts <refDir> <camDir> <truth.json> [...more truth]
import sharp from '../server/node_modules/sharp/lib/index.js';
import { readdirSync, readFileSync } from 'node:fs';
import { cardHash, distance, hamming, colorDist, CardHash, BITS } from '../src/vision/cardHash';

const [refDir, camDir, ...truths] = process.argv.slice(2);
async function hashFile(p: string, w?: number): Promise<CardHash> {
  const img = sharp(p).removeAlpha();
  const { data, info } = await (w ? img.resize(w) : img).raw().toBuffer({ resolveWithObject: true });
  return cardHash(data, info.width, info.height, info.channels);
}
(async () => {
  const refs = readdirSync(refDir).sort();
  const H: CardHash[] = [];
  const t0 = Date.now();
  for (let i = 0; i < refs.length; i += 32) {
    const part = await Promise.all(refs.slice(i, i + 32).map((f) => hashFile(`${refDir}/${f}`, 160)));
    H.push(...part);
  }
  console.log(`indexed ${refs.length} in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  const code = (f: string) => f.split('_')[0].split('.')[0];
  for (const tf of truths) {
    const truth: Record<string, string> = JSON.parse(readFileSync(tf, 'utf8'));
    let top1 = 0, top5 = 0, sameCode = 0, n = 0, multi = 0, multiOk = 0;
    const gaps: number[] = [];
    const t1 = Date.now();
    for (const [cam, ref] of Object.entries(truth)) {
      const q = await hashFile(`${camDir}/${cam}`);
      const d = H.map((h) => distance(q, h));
      const order = d.map((x, i) => i).sort((a, b) => d[a] - d[b]);
      const want = refs.indexOf(ref);
      const rank = order.indexOf(want);
      n++;
      if (rank === 0) top1++;
      if (rank < 5) top5++;
      if (code(refs[order[0]]) === code(ref)) sameCode++;
      const isMulti = refs.filter((r) => code(r) === code(ref)).length > 1;
      if (isMulti) { multi++; if (rank === 0) multiOk++; }
      gaps.push(d[order[1]] - d[order[0]]);
    }
    const ms = (Date.now() - t1) / n;
    console.log(`${tf.split('/').pop()}: exact printing ${(100 * top1 / n).toFixed(1)}%  top-5 ${(100 * top5 / n).toFixed(1)}%  right card (any printing) ${(100 * sameCode / n).toFixed(1)}%  | among cards with several printings ${(100 * multiOk / multi).toFixed(1)}% (${multi})  | ${ms.toFixed(1)} ms/scan (JS, ${refs.length} refs)`);
  }
})();
