// Run: npx tsx --tsconfig tools/tsconfig.test.json tools/test-details.ts [--live]
// Promo marks, language, and (with --live, real Scryfall data) the promo cards that 2.2 got wrong:
// FNM Desert (f08 8) and the 10th Edition "MAGIC" watermark Faerie Conclave (p10e 1).
import { detectLanguage, mtgPromoScore, promoMarks, scriptLang } from '../src/scan/details';
import { identifyByPicture } from '../src/vision/byPicture';
import { __setIds } from '../src/vision/pictureDb';
import { cluesFrom } from '../src/scan/parse';
import { identify } from '../src/scan/match';
import { refineWithDetail, otherPromoScore } from '../src/vision/detail';
import { inLanguage } from '../src/services/language';
import { withPrice } from '../src/store';
import type { PlacedLine } from '../src/games/types';

let fail = 0;
const eq = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fail++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}: ${JSON.stringify(got)}${ok ? '' : ` (want ${JSON.stringify(want)})`}`);
};
const L = (t: string, u: number, v: number, rh = 0.03): PlacedLine => ({ t, u, v, rh });

// OCR the way ML Kit returns these cards
const conclaveP10e: PlacedLine[] = [
  L('Faerie Conclave', 0.3, 0.06),
  L('Land', 0.12, 0.56),
  L('Faerie Conclave comes into play tapped.', 0.45, 0.62, 0.02),
  L('MAGIC', 0.5, 0.72, 0.06), // the big holo watermark across the text box
  L('1U: Faerie Conclave becomes a 2/1 blue Faerie', 0.45, 0.78, 0.02),
  L('Stephan Martiniere', 0.25, 0.93, 0.015),
  L('™ & © 1993-2007 Wizards of the Coast, Inc.', 0.55, 0.96, 0.015),
];
const desertFnm: PlacedLine[] = [
  L('Desert', 0.2, 0.06),
  L('Land - Desert', 0.2, 0.56),
  L('T: Add 1 to your mana pool.', 0.4, 0.63, 0.02),
  L('FNM', 0.5, 0.74, 0.05), // the FNM logo watermark
  L('Illus. Glen Angus', 0.25, 0.93, 0.015),
  L('™ & © 2008 Wizards of the Coast', 0.55, 0.96, 0.015),
];

// ---------------------------------------------------------------- marks
eq('MAGIC watermark seen', promoMarks(conclaveP10e, 'mtg'), ['mtg-watermark']);
eq('FNM watermark seen', promoMarks(desertFnm, 'mtg'), ['fnm']);
eq('"Magic" in rules text is not a watermark', promoMarks([L('Magic: The Gathering', 0.5, 0.96)], 'mtg'), []);
eq('prerelease date stamp', promoMarks([L('Sheoldred', 0.2, 0.06), L('2022', 0.85, 0.5)], 'mtg').sort(), ['datestamp']);
eq('Pokémon black star', promoMarks([L('Pikachu 60 HP', 0.4, 0.05), L('SWSH050', 0.2, 0.95)], 'pokemon'), ['blackstar']);
eq('Pokémon staff stamp', promoMarks([L('STAFF', 0.8, 0.45), L('Pikachu', 0.3, 0.05)], 'pokemon'), ['staff']);
eq('One Piece judge/winner stamps', promoMarks([L('WINNER', 0.7, 0.4), L('P-043', 0.8, 0.95)], 'onepiece'), ['winner']);

// scoring against Scryfall fields
eq('p10e (mtg watermark) gets the mark', mtgPromoScore({ watermark: 'mtg', promo_types: ['setpromo', 'tourney'], set_type: 'promo' }, ['mtg-watermark']), 6);
eq('10E ★ foil loses when MAGIC seen', mtgPromoScore({ set_type: 'core' }, ['mtg-watermark']), -3);
eq('FNM printing wins with FNM seen', mtgPromoScore({ watermark: 'fnm', promo_types: ['tourney', 'fnm'], set_type: 'promo' }, ['fnm']), 6);
eq('promo with no mark seen: small penalty only', mtgPromoScore({ set_type: 'promo', promo_types: ['tourney'] }, []), -1);
eq('booster-fun is not a promo', mtgPromoScore({ set_type: 'expansion', promo_types: ['boosterfun'] }, []), 0);
eq('Pokémon promo set fits a black star', otherPromoScore({ setName: 'SWSH Black Star Promos' } as any, ['blackstar']), 5);

// ---------------------------------------------------------------- language
const L2 = (ts: string[]) => ts.map((t, i) => L(t, 0.4, 0.1 + i * 0.1));
eq('footer DE', detectLanguage(L2(['Llanowarelfen', '168/269 C', 'DOM • DE Anson Maddocks']), 'mtg').lang, 'de');
eq('old German card by words', detectLanguage(L2(['Llanowarelfen', 'Kreatur - Elf Druide', 'Tappe: Erhalte G.']), 'mtg').lang, 'de');
eq('old French card by words', detectLanguage(L2(['Elfes de Llanowar', 'Créature : elfe et druide', 'Lorsque ... votre ... cible']), 'mtg').lang, 'fr');
eq('Italian Pokémon', detectLanguage(L2(['Pikachu PS 60', 'Debolezza', 'Resistenza', 'Ritirata']), 'pokemon').lang, 'it');
eq('Spanish Pokémon', detectLanguage(L2(['Pikachu PS 60', 'Debilidad', 'Resistencia', 'Retirada']), 'pokemon').lang, 'es');
eq('English stays English', detectLanguage(L2(['Llanowar Elves', 'Creature - Elf Druid', 'T: Add G to your mana pool.']), 'mtg').lang, 'en');
eq('Japanese script', scriptLang(['ピカチュウ', 'でんげき', 'ワザ']), 'ja');
eq('Korean script', scriptLang(['피카츄', '전기 공격', '포켓몬']), 'ko');
eq('Chinese script', scriptLang(['皮卡丘', '电击', '对手的宝可梦']), 'zhs');

(async () => {
  if (!process.argv.includes('--live')) return done();
  // ---------------------------------------------------------------- live: picture finds the look-alike group, details pick
  const CONCLAVE = ['69df4707-09c5-48e7-9681-0cf7960aeeb1', '29e8460b-cf14-40cc-8adc-c8650c6a02d1', '2e18f380-320c-4f53-9270-debf3e00914a', 'f85143ec-37d1-43d3-8c65-764e52f9aa15', 'd7ca7496-bfdf-49ce-b794-563786a14a92'];
  __setIds('mtg', CONCLAVE);
  const grp = CONCLAVE.map((_, i) => ({ g: 'mtg', i, d: 0.15 + i * 0.004 }));
  let clues = cluesFrom(['Faerie Conclave'], ['Stephan Martiniere', '™ & © 1993-2007 Wizards of the Coast, Inc.']);
  clues.marks = promoMarks(conclaveP10e, 'mtg');
  let m = await identifyByPicture(grp, clues, conclaveP10e, 'black');
  eq('Faerie Conclave with MAGIC watermark → p10e 1', [m?.card.setCode, m?.card.collectorNumber, m?.card.watermark], ['P10E', '1', 'mtg']);

  const DESERT = ['cede6157-7afc-4042-b4ae-6c6a2b62465f', 'dbc4396e-a463-41df-a3c7-0ac78e8aa619', 'b94cad14-1324-4611-9024-3839d01a82d9'];
  __setIds('mtg', DESERT);
  const dg = DESERT.map((_, i) => ({ g: 'mtg', i, d: 0.16 + i * 0.003 }));
  clues = cluesFrom(['Desert'], ['Illus. Glen Angus', '™ & © 2008 Wizards of the Coast']);
  clues.marks = promoMarks(desertFnm, 'mtg');
  m = await identifyByPicture(dg, clues, desertFnm, 'black');
  eq('Desert with FNM watermark → f08 8 (FNM 2008)', [m?.card.setCode, m?.card.collectorNumber, m?.card.foil], ['F08', '8', true]);
  // watermark under glare (not read): the © 2008 still points at FNM 2008 over From the Vault 2012
  clues = cluesFrom(['Desert'], ['™ & © 2008 Wizards of the Coast']);
  clues.marks = [];
  m = await identifyByPicture(dg, clues, [], 'black');
  eq('Desert, no watermark read, © 2008 → f08', m?.card.setCode, 'F08');
  // nothing readable: a guess, flagged, with the close matches kept for the picker
  m = await identifyByPicture(dg, null, [], null);
  eq('Desert, nothing readable → check + close matches', [m?.card.needsCheck, (m?.group.length ?? 0) >= 3], [true, true]);

  // text-only path (no picture database yet)
  clues = cluesFrom(['Desert'], ['Illus. Glen Angus', '™ & © 2008 Wizards of the Coast']);
  clues.marks = ['fnm'];
  const t = await identify(clues, 'black');
  eq('text path: Desert + FNM → f08 8', [t?.card.setCode, t?.card.collectorNumber], ['F08', '8']);

  // detail pass corrects a first guess
  __setIds('mtg', CONCLAVE);
  const first = await identifyByPicture(grp, cluesFrom(['Faerie Conclave'], []), [], 'black');
  const guess = { ...first!.card, alternatives: first!.group.filter((g) => g.id !== first!.card.id) };
  const r = await refineWithDetail(guess, conclaveP10e, null);
  eq('detail look: MAGIC read → switches to p10e', [r.card.setCode, r.card.collectorNumber, r.changed], ['P10E', '1', true]);

  // language: German Llanowar Elves (DOM 168) has no price of its own → English price × 0.8
  const en = withPrice({ ...(await identify(cluesFrom(['Llanowar Elves'], ['168/269 C', 'DOM • EN']), 'black'))!.card, priceNonfoil: 1, priceUsd: 1, prices: { tcg: [1, 2] } });
  const de = withPrice(await inLanguage(en, 'de'));
  eq('German printing found, priced at English × 0.8', [de.lang, de.printedName, de.langFactor, de.priceUsd], ['de', 'Llanowarelfen', 0.8, 0.8]);
  done();
})();

function done() {
  console.log(fail ? `\n${fail} FAILED` : '\nall passed');
  process.exit(fail ? 1 : 0);
}
