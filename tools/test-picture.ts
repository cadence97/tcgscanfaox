// Run: npx tsx --tsconfig tools/tsconfig.test.json tools/test-picture.ts
// Picture-first identification with live Scryfall data: the picture finds a look-alike group
// (same art printed several times), the printed text picks the exact printing inside it.
import { identifyByPicture, pictureVerdict } from '../src/vision/byPicture';
import { __setIds } from '../src/vision/pictureDb';
import { cluesFrom } from '../src/scan/parse';

let fail = 0;
const eq = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fail++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}: ${JSON.stringify(got)}${ok ? '' : ` (want ${JSON.stringify(want)})`}`);
};
// Faerie Conclave, Stephan Martiniere art: 10E, 10E★ (foil), p10e promo, C13 all share the picture
const IDS = ['69df4707-09c5-48e7-9681-0cf7960aeeb1', '29e8460b-cf14-40cc-8adc-c8650c6a02d1', '2e18f380-320c-4f53-9270-debf3e00914a', 'f85143ec-37d1-43d3-8c65-764e52f9aa15', '92e0c1a4-e6f3-494d-9238-913af54dbffb'];
__setIds('mtg', IDS);
const group = [
  { g: 'mtg', i: 0, d: 0.15 },
  { g: 'mtg', i: 1, d: 0.152 },
  { g: 'mtg', i: 2, d: 0.16 },
  { g: 'mtg', i: 3, d: 0.17 },
  { g: 'onepiece', i: 7, d: 0.41 },
];
(async () => {
  eq('verdict: confident, group of 4', [pictureVerdict(group).sure, pictureVerdict(group).group.length], [true, 4]);
  eq('verdict: unrelated cards close together → not used', pictureVerdict([{ g: 'mtg', i: 0, d: 0.3 }, { g: 'mtg', i: 9, d: 0.32 }]).use, false);

  let m = await identifyByPicture(group, cluesFrom(['Faerie Conclave'], ['Stephan Martiniere', '™ & © 1993-2007 Wizards of the Coast, Inc. ★351/383']), [], 'black');
  eq('★ on the card → 10E 351★ foil', [m?.card.setCode, m?.card.collectorNumber, m?.card.foil, m?.confidence], ['10E', '351★', true, 'exact']);
  m = await identifyByPicture(group, cluesFrom(['Faerie Conclave'], ['Stephan Martiniere', '™ & © 1993-2007 Wizards of the Coast, Inc. 351/383']), [], 'black');
  eq('no ★, © 2007 → 10E 351', [m?.card.setCode, m?.card.collectorNumber, m?.card.foil], ['10E', '351', false]);
  m = await identifyByPicture(group, cluesFrom(['Faerie Conclave'], ['™ & © 1993-2013 Wizards of the Coast']), [], 'black');
  eq('© 2013 → Commander 2013', [m?.card.setCode], ['C13']);
  m = await identifyByPicture(group, null, [], null);
  eq('footer unreadable → cheapest of the group, flagged to check', [m?.card.needsCheck, m?.confidence], [true, 'name']);

  // a weak picture match whose printed name says something else → hand over to text reading
  m = await identifyByPicture([{ g: 'mtg', i: 3, d: 0.29 }, { g: 'mtg', i: 9, d: 0.4 }], cluesFrom(['Lightning Bolt'], []), [], null);
  eq('weak picture contradicted by the name → not used', m, null);

  // Benedikta: the picture alone, no readable text
  __setIds('mtg', ['92e0c1a4-e6f3-494d-9238-913af54dbffb']);
  m = await identifyByPicture([{ g: 'mtg', i: 0, d: 0.14 }, { g: 'mtg', i: 0, d: 0.45 }], null, [], null);
  eq('Benedikta by picture only', [m?.card.flavorName, m?.card.setCode, m?.card.variant, m?.confidence], ['Benedikta Harman', 'FCA', 'Borderless · Masterpiece', 'exact']);

  console.log(fail ? `\n${fail} FAILED` : '\nall passed');
  process.exit(fail ? 1 : 0);
})();
