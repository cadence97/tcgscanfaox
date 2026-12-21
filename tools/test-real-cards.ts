// Run: npx tsx --tsconfig tools/tsconfig.test.json tools/test-real-cards.ts
// Live Scryfall: cards that 1.4 could not scan, with OCR text the way ML Kit returns it.
import { cluesFrom } from '../src/scan/parse';
import { identify } from '../src/scan/match';
import { buildIndex } from '../src/scan/names';

let fail = 0;
const eq = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fail++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}: ${JSON.stringify(got)}${ok ? '' : ` (want ${JSON.stringify(want)})`}`);
};

(async () => {
  // the phone's name list holds card names, not flavor names
  buildIndex(['Ishai, Ojutai Dragonspeaker', 'Faerie Conclave', 'Lightning Bolt', 'Desert']);

  // Benedikta Harman (FCA 53, borderless, flavor name of Ishai, Ojutai Dragonspeaker)
  let m = await identify(cluesFrom(['Benedikta Harman', 'Ishai, Ojutai Dragonspeaker'], ['D 0053 PFFVI', 'FCA • EN ✎ Yoshitaka Amano']), 'black');
  eq('Benedikta by set+number', [m?.card.name, m?.card.setCode, m?.card.collectorNumber, m?.confidence], ['Ishai, Ojutai Dragonspeaker', 'FCA', '53', 'exact']);
  eq('Benedikta flavor name kept', m?.card.flavorName, 'Benedikta Harman');
  eq('Benedikta variant', m?.card.variant, 'Borderless · Masterpiece');
  // footer unreadable (glare): title alone
  m = await identify(cluesFrom(['Benedikta Harman'], []), null);
  eq('Benedikta by flavor name only', [m?.card.setCode, m?.card.collectorNumber], ['FCA', '53']);

  // Faerie Conclave, 10th Edition FOIL: no set code printed, "★351/383", © 1993-2007
  m = await identify(cluesFrom(['Faerie Conclave'], ['Stephan Martiniere', '™ & © 1993-2007 Wizards of the Coast, Inc. ★351/383']), 'black');
  eq('Faerie Conclave → 10E 351★ foil', [m?.card.setCode, m?.card.collectorNumber, m?.card.foil], ['10E', '351★', true]);
  // same card, non-foil copy
  m = await identify(cluesFrom(['Faerie Conclave'], ['Stephan Martiniere', '™ & © 1993-2007 Wizards of the Coast, Inc. 351/383']), 'black');
  eq('Faerie Conclave non-foil → 10E 351', [m?.card.setCode, m?.card.collectorNumber, m?.card.foil], ['10E', '351', false]);

  console.log(fail ? `\n${fail} FAILED` : '\nall passed');
  process.exit(fail ? 1 : 0);
})();
