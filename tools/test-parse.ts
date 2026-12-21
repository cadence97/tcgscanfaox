// Run: npx tsx tools/test-parse.ts
// OCR samples written the way ML Kit returns text blocks for real cards (incl. typical noise).
import { cleanTitle, nameMatch, parseFooter } from '../src/scan/parse';

let fail = 0;
const eq = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fail++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}: ${JSON.stringify(got)}${ok ? '' : ` (want ${JSON.stringify(want)})`}`);
};

// --- titles
eq('title plain', cleanTitle(['Counterspell']), 'Counterspell');
eq('title mana noise', cleanTitle(['Lightning Bolt @']), 'Lightning Bolt');
eq('title digits', cleanTitle(['Smothering Tithe 3']), 'Smothering Tithe');
eq('title apostrophe', cleanTitle(["Kodama’s Reach 2"]), "Kodama's Reach");
eq('title comma', cleanTitle(['Thalia, Guardian of Thraben 1']), 'Thalia, Guardian of Thraben');
eq('title skip junk block', cleanTitle(['@ 2', 'Llanowar Elves']), 'Llanowar Elves');
eq('title DFC marker', cleanTitle(['O Delver of Secrets']), 'Delver of Secrets');

// --- 2023+ footer: rarity first
let f = parseFooter('U 0114\nDSC • EN ✎ ZACK STELLA');
eq('2023 set', f.set, 'DSC');
eq('2023 number', f.number, '114');
eq('2023 rarity', f.rarity, 'U');

f = parseFooter('C 0060\nINR • EN ✎ Nils Hamm');
eq('INR set/num', [f.set, f.number], ['INR', '60']);

// --- 2015-2022 footer: number/total rarity
f = parseFooter('168/269 C\nDOM • EN  ✎ Kev Walker');
eq('2018 set/num/rarity', [f.set, f.number, f.rarity], ['DOM', '168', 'C']);
f = parseFooter('0057/0451 M\nCMM*EN Mark Behm');
eq('OCR star instead of dot', [f.set, f.number], ['CMM', '57']);
f = parseFooter('227/271 C\nFDN - EN Kev Walker');
eq('OCR dash', [f.set, f.number], ['FDN', '227']);

// --- old cards: no set line
f = parseFooter('Illus. Kev Walker\n™ & © 1995 Wizards of the Coast, Inc.');
eq('old artist', f.artist, 'Kev Walker');
eq('old year', f.year, 1995);
eq('old no set', f.set, null);

// --- artist names that contain a language code must not become set codes
f = parseFooter('Illus. Stephen Daniele\n© 1997 Wizards');
eq('STEPHEN is not set STEPH', [f.set, f.artist], [null, 'Stephen Daniele']);
f = parseFooter('Illus. Dan Frazier\nKAREN? no: Illus. Karen Lindstrom');
eq('KAREN not set KAR', f.set, null);

// --- 10th Edition foil: ★ before the number, © range
f = parseFooter('Stephan Martiniere\n™ & © 1993-2007 Wizards of the Coast, Inc. ★351/383');
eq('10E star foil', [f.number, f.total, f.star], ['351', '383', true]);
eq('© range takes the last year', f.year, 2007);
f = parseFooter('168/269 C\nDOM • EN  ✎ Kev Walker');
eq('no star on a normal card', f.star, false);
f = parseFooter('D 0053 PFFVI\nFCA • EN ✎ Yoshitaka Amano');
eq('FCA footer', [f.set, f.number], ['FCA', '53']);

// --- matching
eq('fuzzy name ok', nameMatch('Smothenng Tithe', 'Smothering Tithe') > 0.8, true);
eq('DFC face match', nameMatch('Delver of Secrets', 'Delver of Secrets // Insectile Aberration') === 1, true);
eq('different card', nameMatch('Counterspell', 'Lightning Bolt') < 0.5, true);

console.log(fail ? `\n${fail} FAILED` : '\nall passed');
process.exit(fail ? 1 : 0);
