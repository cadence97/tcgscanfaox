// Run: npx tsx --tsconfig tools/tsconfig.test.json tools/bench-retry.ts <modes…>
// Same as bench-decision, plus the "second look" crops (RETRY_BOXES) when the first look isn't sure.
import sharp from '../server/node_modules/sharp/lib/index.js';
import { readdirSync, readFileSync } from 'node:fs';
import { cardHash, distance, hamming, RETRY_BOXES, CardHash } from '../src/vision/cardHash';
import { pictureVerdict } from '../src/vision/byPicture';
const raw = async (p: string, ref: boolean) => {
  const im = sharp(p).removeAlpha();
  return (ref ? im.resize(160, 224, { fit: 'fill' }) : im).raw().toBuffer({ resolveWithObject: true });
};
(async () => {
  const refs = readdirSync('/home/claude/opimg').sort();
  const H: CardHash[] = [];
  for (let i = 0; i < refs.length; i += 32) H.push(...(await Promise.all(refs.slice(i, i + 32).map(async (f) => { const { data, info } = await raw(`/home/claude/opimg/${f}`, true); return cardHash(data, info.width, info.height, info.channels); }))));
  const top = (q: CardHash) => { const d = H.map((h) => distance(q, h)); return d.map((x, i) => ({ g: 'onepiece', i, d: x })).sort((a, b) => a.d - b.d).slice(0, 12); };
  for (const t of process.argv.slice(2)) {
    const truth = JSON.parse(readFileSync(`/home/claude/bench/truth_${t}.json`, 'utf8'));
    let n = 0, exact = 0, group = 0, wrong = 0, unused = 0, retried = 0;
    for (const [cam, ref] of Object.entries<string>(truth)) {
      n++;
      const { data, info } = await raw(`/home/claude/bench/cam/${cam}`, false);
      let hits = top(cardHash(data, info.width, info.height, info.channels));
      if (!pictureVerdict(hits).sure) {
        retried++;
        // second look: best distance per card across the retry crops
        const best = new Map<number, number>();
        for (const h of hits) best.set(h.i, h.d);
        for (const b of RETRY_BOXES) for (const h of top(cardHash(data, info.width, info.height, info.channels, b))) best.set(h.i, Math.min(best.get(h.i) ?? 9, h.d));
        hits = [...best].map(([i, d]) => ({ g: 'onepiece', i, d })).sort((a, b) => a.d - b.d).slice(0, 12);
      }
      const v = pictureVerdict(hits);
      const want = refs.indexOf(ref);
      if (!v.use) { unused++; continue; }
      const g = v.group.map((h) => h.i);
      if (g[0] === want) exact++;
      else if (g.includes(want) || hamming(H[want].bits, H[g[0]].bits) <= 12) group++;
      else wrong++;
    }
    const p = (x: number) => `${((100 * x) / n).toFixed(1)}%`;
    console.log(`${t}: picture used ${p(n - unused)} | exact ${p(exact)} | look-alike group ${p(group)} | WRONG ${p(wrong)} | fell back to text ${p(unused)} | needed a second look ${p(retried)}`);
  }
})();
