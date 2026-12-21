/* Offline name matching + art refinement tests. */
import { buildIndex, matchName } from '../src/scan/names';
import { __setArtDistance, refineByArt, Match } from '../src/scan/match';

let fail = 0;
const ok = (n: string, c: boolean, x = '') => {
  console.log(`${c ? 'PASS' : 'FAIL'}  ${n}${x ? '  ' + x : ''}`);
  if (!c) fail++;
};

// ~35k names: real ones plus random fillers, like Scryfall's full catalog
const real = ['Lightning Bolt', 'Lightning Helix', 'Lightning Axe', 'Serra Angel', 'Llanowar Elves', 'Counterspell', 'Delver of Secrets // Insectile Aberration', 'Bloodthirsty Conqueror', 'Sol Ring', "Urza's Saga", 'Swords to Plowshares', 'Thoughtseize', 'Birds of Paradise', 'Island', 'Forest', 'Brainstorm', 'Ponder', 'Preordain'];
const syl = ['ka', 'zor', 'ith', 'mel', 'dra', 'vex', 'on', 'ul', 'thar', 'sky', 'bane', 'rift', 'gal', 'mor', 'ia', 'quen'];
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const filler: string[] = [];
for (let i = 0; i < 35000; i++) {
  const w = () => Array.from({ length: 2 + Math.floor(rnd() * 2) }, () => syl[Math.floor(rnd() * syl.length)]).join('');
  const s = `${w()} ${w()}${rnd() < 0.4 ? ' ' + w() : ''}`;
  filler.push(s.replace(/\b\w/g, (c) => c.toUpperCase()));
}
buildIndex([...real, ...filler]);

const cases: [string, string | null][] = [
  ['Lightning Bolt', 'Lightning Bolt'],
  ['Llghtning Bo1t', 'Lightning Bolt'],
  ['LIGHTNING BOLT', 'Lightning Bolt'],
  ['Lightnin Bolt', 'Lightning Bolt'],
  ['Serra Ange1', 'Serra Angel'],
  ['Delver of Secrets', 'Delver of Secrets // Insectile Aberration'],
  ['Insectile Aberration', 'Delver of Secrets // Insectile Aberration'],
  ['Urzas Saga', "Urza's Saga"],
  ['Bloodthirsty Conqueror Creature Vampire', 'Bloodthirsty Conqueror'],
  ['Swords to Plowshare', 'Swords to Plowshares'],
  ['qwxz plorth', null],
];
let worst = 0;
for (const [t, want] of cases) {
  const t0 = Date.now();
  const got = matchName(t)?.name ?? null;
  worst = Math.max(worst, Date.now() - t0);
  ok(`name "${t}"`, got === want, String(got));
}
ok('slowest lookup under 60 ms (35k names)', worst < 60, `${worst} ms`);

// art refinement: pick the printing whose art is closest
(async () => {
  const pr = (id: string, art: string) => ({ id, name: 'Lightning Bolt', set: id, collector_number: '1', rarity: 'common', image_uris: { normal: 'n', small: 's', large: 'l', art_crop: art }, prices: {} });
  const cands = [pr('m10', 'artA'), pr('a25', 'artB'), pr('2x2', 'artC')];
  const m: Match = { card: { uid: 'u1', id: 'm10', name: 'Lightning Bolt', artCrop: 'artA' } as any, confidence: 'name', key: 'm10', candidates: cands };
  __setArtDistance(async (_s, urls) => urls.map((u) => ({ artA: 0.7, artB: 0.21, artC: 0.9 } as any)[u] ?? 9));
  const r = await refineByArt(m, [0.1, 0.2]);
  ok('art picks the closest printing', r?.key === 'a25', String(r?.key));
  ok('art keeps the scan uid', r?.card.uid === 'u1');
  __setArtDistance(async (_s, urls) => urls.map((u) => ({ artA: 0.3, artB: 0.27, artC: 0.9 } as any)[u] ?? 9));
  ok('no switch when not clearly closer', (await refineByArt(m, [0.1])) === null);
  __setArtDistance(async (_s, urls) => urls.map(() => 0.8));
  ok('no switch when nothing looks alike', (await refineByArt(m, [0.1])) === null);
  ok('no art, no change', (await refineByArt(m, null)) === null);
  console.log(fail ? `\n${fail} FAILED` : '\nall name/art tests passed');
  process.exit(fail ? 1 : 0);
})();
