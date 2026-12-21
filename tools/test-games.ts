// Run: npx tsx --tsconfig tools/tsconfig.test.json tools/test-games.ts [--live]
// Game detection, per-game OCR parsing, printing choice by picture, and the foil detector.
// --live also asks optcgapi.com for real One Piece printings.
import { detectGame, scoreGames } from '../src/games/detect';
import { parsePokemon, isSecret, tcgdexToCandidate } from '../src/games/pokemon';
import { parseOnePiece, opVariant, optcgToCandidate, onePieceCandidates } from '../src/games/onepiece';
import { parseRiftbound, riftcodexToCandidate } from '../src/games/riftbound';
import { candidateToCard, pickByPicture, __setWholeDistance, identifyOther } from '../src/games/identify';
import { __setHttp } from '../src/games/http';
import { judgeFoil, GW, GH } from '../src/scan/foil';
import { withPrice, nextFinish } from '../src/store';
import type { PlacedLine } from '../src/games/types';

let fail = 0;
const eq = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fail++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}: ${JSON.stringify(got)}${ok ? '' : ` (want ${JSON.stringify(want)})`}`);
};
const L = (t: string, u: number, v: number, rh = 0.04): PlacedLine => ({ t, u, v, rh });

// ---------------------------------------------------------------- OCR samples (ML Kit style)
const charizardSIR: PlacedLine[] = [
  L('STAGE 2 Charizard ex 330 HP', 0.4, 0.05),
  L('Evolves from Charmeleon', 0.3, 0.09, 0.02),
  L('Tera', 0.1, 0.5),
  L('Infernal Reign', 0.3, 0.62),
  L('Burning Darkness 180+', 0.4, 0.75),
  L('weakness x2 resistance retreat', 0.5, 0.86, 0.02),
  L('G OBF EN 223/197 ★', 0.2, 0.955, 0.02),
  L('©2023 Pokémon / Nintendo / Creatures / GAME FREAK', 0.6, 0.975, 0.015),
];
const baseCharizard: PlacedLine[] = [
  L('Charizard 120 HP', 0.45, 0.06),
  L('Evolves from Charmeleon', 0.3, 0.1, 0.02),
  L('Energy Burn', 0.4, 0.6),
  L('Fire Spin 100', 0.4, 0.72),
  L('weakness resistance retreat cost', 0.5, 0.86, 0.02),
  L('Illus. Mitsuhiro Arita', 0.3, 0.93, 0.015),
  L('©1995, 96, 98, 99 Nintendo, Creatures, GAMEFREAK. ©1999 Wizards. 4/102', 0.5, 0.97, 0.015),
];
const opLuffy: PlacedLine[] = [
  L('5000', 0.1, 0.05),
  L('[On Play] Up to 1 of your opponent\'s Characters', 0.5, 0.55, 0.02),
  L('DON!! x1', 0.3, 0.6, 0.02),
  L('Monkey.D.Luffy', 0.5, 0.86, 0.05),
  L('Straw Hat Crew / Four Emperors', 0.5, 0.91, 0.02),
  L('SEC OP05-119', 0.8, 0.95, 0.02),
];
const rbYi: PlacedLine[] = [
  L('Master Yi', 0.5, 0.56, 0.05),
  L('Honed', 0.5, 0.6, 0.03),
  L('[Assault 2] When I attack, deal 2 to a unit here.', 0.5, 0.72, 0.02),
  L('OGN • 257/298', 0.2, 0.95, 0.02),
  L('™ & © 2025 Riot Games', 0.7, 0.97, 0.015),
];
const mtgBolt = ['Lightning Bolt', 'Instant', 'Lightning Bolt deals 3 damage to any target.', 'C 0153', 'M11 • EN ✎ Christopher Moeller', '™ & © 2010 Wizards of the Coast'];

eq('detect pokemon SIR', detectGame(charizardSIR), 'pokemon');
eq('detect pokemon base set', detectGame(baseCharizard), 'pokemon');
eq('detect one piece', detectGame(opLuffy), 'onepiece');
eq('detect riftbound', detectGame(rbYi), 'riftbound');
eq('detect magic', detectGame(mtgBolt), 'mtg');
eq('detect nothing from a bare title', detectGame(['Counterspell']), null);
console.log('     scores (SIR):', JSON.stringify(scoreGames(charizardSIR)));

// ---------------------------------------------------------------- Pokémon
let p = parsePokemon(charizardSIR);
eq('pkmn name', p.name, 'Charizard ex');
eq('pkmn number', [p.number, p.total], ['223', '197']);
eq('pkmn hp', p.hp, 330);
eq('pkmn regulation', p.regulation, 'G');
eq('pkmn secret (223/197)', isSecret(p.number, p.total), true);
p = parsePokemon(baseCharizard);
eq('pkmn base name', p.name, 'Charizard');
eq('pkmn base number', [p.number, p.total], ['4', '102']);
eq('pkmn base WOTC', p.wotc, true);
eq('pkmn base year', p.year, 1999);
eq('pkmn TG number', parsePokemon([L('Pikachu 60 HP', 0.4, 0.05), L('TG05/TG30', 0.2, 0.95)]).number, 'TG5');
eq('not secret 136/189', isSecret('136', '189'), false);
eq('black star promo code', parsePokemon([L('Pikachu 60 HP', 0.4, 0.05), L('SWSH050', 0.15, 0.95)]).promo, 'SWSH050');
eq('SV black star with EN', parsePokemon([L('Mew ex 180 HP', 0.4, 0.05), L('SVP EN 053', 0.15, 0.95)]).promo, 'SVP053');
eq('regular card has no promo code', parsePokemon(charizardSIR).promo, null);

// TCGdex record (shape from api.tcgdex.net/v2/en/cards/{id})
const tcgdexSir = {
  id: 'sv03-223',
  localId: '223',
  name: 'Charizard ex',
  image: 'https://assets.tcgdex.net/en/sv/sv03/223',
  rarity: 'Special illustration rare',
  illustrator: 'PLANETA Mochizuki',
  hp: 330,
  regulationMark: 'G',
  set: { id: 'sv03', name: 'Obsidian Flames', cardCount: { official: 197, total: 230 }, releaseDate: '2023-08-11' },
  variants: { normal: false, reverse: false, holo: true, firstEdition: false },
  pricing: { tcgplayer: { unit: 'USD', holofoil: { marketPrice: 52.4, lowPrice: 45 } }, cardmarket: { trend: 40.1, 'trend-holo': 44.2 } },
};
const sirC = tcgdexToCandidate(tcgdexSir);
eq('tcgdex variant', sirC.variant, 'Special Illustration Rare');
eq('tcgdex finishes', sirC.finishes, ['holo']);
eq('tcgdex price', sirC.usd.holo, 52.4);
const revC = tcgdexToCandidate({
  id: 'sv01-012', localId: '012', name: 'Sprigatito', image: 'x', rarity: 'Common',
  set: { id: 'sv01', name: 'Scarlet & Violet', cardCount: { official: 198 } },
  variants: { normal: true, reverse: true, holo: false },
  pricing: { tcgplayer: { normal: { marketPrice: 0.12 }, 'reverse-holofoil': { marketPrice: 0.45 } } },
});
eq('tcgdex normal+reverse', [revC.finishes, revC.usd.normal, revC.usd.reverse], [['normal', 'reverse'], 0.12, 0.45]);

// finish switching + price follows finish
let card = withPrice(candidateToCard('pokemon', revC));
eq('starts plain at normal price', [card.finish, card.priceUsd], ['normal', 0.12]);
card = withPrice(nextFinish(card));
eq('foil button → reverse price', [card.finish, card.foil, card.priceUsd], ['reverse', true, 0.45]);
card = withPrice({ ...card, condition: 'LP' });
eq('LP discount on reverse', card.priceUsd, 0.38);

// ---------------------------------------------------------------- One Piece
const op = parseOnePiece(opLuffy);
eq('op code', op.code, 'OP05-119');
eq('op rarity', op.rarity, 'SEC');
eq('op name', op.name, 'Monkey.D.Luffy');
eq('op code with O for 0', parseOnePiece([L('SR OPO1-120', 0.8, 0.95)]).code, 'OP01-120');
eq('op starter', parseOnePiece([L('C ST10-006', 0.8, 0.95)]).code, 'ST10-006');
eq('op promo', parseOnePiece([L('P P-043', 0.8, 0.95)]).code, 'P-043');
eq('op variant tags', opVariant('Monkey.D.Luffy (119) (SP) (Gold)'), 'SP · Gold');
eq('op base print no tag', opVariant('Donquixote Doflamingo (060)'), undefined);

// ---------------------------------------------------------------- Riftbound
const rb = parseRiftbound(rbYi);
eq('rb code', [rb.set, rb.number, rb.total], ['OGN', '257', '298']);
eq('rb signature', parseRiftbound([L('UNL • 229*/219', 0.2, 0.95)]).number, '229*');
const rbC = riftcodexToCandidate({
  id: '69c4', name: 'Vi - Piltover Enforcer (Signature)', riftbound_id: 'unl-229*-219', tcgplayer_id: '685522', collector_number: 229,
  classification: { type: 'Legend', rarity: 'Rare', domain: ['Fury', 'Order'] }, set: { set_id: 'UNL', label: 'Unleashed' },
  media: { image_url: 'https://cmsassets.rgpub.io/x.png', artist: 'Jonathan Santoro' }, metadata: { alternate_art: false, overnumbered: false, signature: true },
});
eq('rb candidate', [rbC.name, rbC.variant, rbC.finishes, rbC.tcgplayerId], ['Vi - Piltover Enforcer', 'Signature', ['foil'], 685522]);

// ---------------------------------------------------------------- picking the printing by picture
const opList = [
  { card_name: 'Monkey.D.Luffy (119)', card_set_id: 'OP05-119', rarity: 'SEC', market_price: 21.03, card_image_id: 'OP05-119', card_image: 'base.jpg' },
  { card_name: 'Monkey.D.Luffy (119) (Alternate Art) (Manga)', card_set_id: 'OP05-119', rarity: 'SEC', market_price: 3915.86, card_image_id: 'OP05-119_p2', card_image: 'manga.jpg' },
  { card_name: 'Monkey.D.Luffy (119) (SP) (Gold)', card_set_id: 'OP05-119', rarity: 'SEC', market_price: 13000, card_image_id: 'OP05-119_p8', card_image: 'gold.jpg' },
].map(optcgToCandidate);

(async () => {
  __setWholeDistance(async (_sig, urls) => urls.map((u) => (u === 'manga.jpg' ? 0.21 : 0.74)));
  let pick = await pickByPicture(opList, [0.1, 0.2]);
  eq('picture picks the manga', [opList[pick.index].variant, pick.clear], ['Alternate Art · Manga', true]);
  __setWholeDistance(async (_sig, urls) => urls.map(() => 0.5));
  pick = await pickByPicture(opList, [0.1, 0.2]);
  eq('unclear picture → base print, not clear', [opList[pick.index].variant ?? 'base', pick.clear], ['base', false]);

  // end to end with a fake optcgapi: unclear art must flag needsCheck and price the base print
  __setHttp(async (url) => (url.includes('/sets/card/OP05-119/') ? opList.map((c) => ({ card_name: c.variant ? `${c.name} (119) (${c.variant.replace(' · ', ') (')})` : `${c.name} (119)`, card_set_id: 'OP05-119', rarity: 'SEC', market_price: c.usd.foil, card_image_id: c.id, card_image: c.image })) : null));
  const m = await identifyOther('onepiece', opLuffy, [0.1]);
  eq('unsure OP → base price + check flag', [m?.card.priceUsd, m?.card.needsCheck, m?.confidence], [21.03, true, 'name']);
  __setWholeDistance(async (_sig, urls) => urls.map((u) => (u === 'gold.jpg' ? 0.18 : 0.8)));
  const g = await identifyOther('onepiece', opLuffy, [0.1]);
  eq('clear gold SP art → $13,000, exact', [g?.card.variant, g?.card.priceUsd, g?.confidence], ['SP · Gold', 13000, 'exact']);

  // ---------------------------------------------------------------- foil detector (simulated tilt)
  const frames = (kind: 'plain' | 'glare' | 'foil' | 'holo' | 'reverse', n = 8) =>
    Array.from({ length: n }, (_, t) => {
      const f: number[] = [];
      for (let gy = 0; gy < GH; gy++)
        for (let gx = 0; gx < GW; gx++) {
          const art = gy >= 1 && gy <= 4;
          const shiny = kind === 'foil' || (kind === 'holo' && art) || (kind === 'reverse' && !art);
          const phase = t * 0.9 + gx * 0.7 + gy * 0.5;
          let L = 120 + 6 * Math.sin(t), hi = 170, a = 5, b = 10;
          if (shiny) {
            a += 22 * Math.sin(phase);
            b += 22 * Math.cos(phase);
            hi += 35 * Math.sin(phase * 1.3);
          }
          // white glare spot sliding along one row
          if (kind === 'glare' && gy === 3 && gx === (t % GW)) hi = 250;
          f.push(L, hi, a, b);
        }
      return f;
    });
  eq('foil: too few frames', judgeFoil(frames('foil', 3), 'mtg').finish, null);
  eq('foil: plain card', judgeFoil(frames('plain'), 'mtg').finish, 'normal');
  eq('foil: lamp glare is not foil', judgeFoil(frames('glare'), 'mtg').finish, 'normal');
  eq('foil: magic foil', judgeFoil(frames('foil'), 'mtg').finish, 'foil');
  eq('foil: pokemon holo', judgeFoil(frames('holo'), 'pokemon', ['normal', 'holo', 'reverse']).finish, 'holo');
  eq('foil: pokemon reverse', judgeFoil(frames('reverse'), 'pokemon', ['normal', 'holo', 'reverse']).finish, 'reverse');
  eq('foil: reverse not offered → holo', judgeFoil(frames('foil'), 'pokemon', ['holo']).finish, 'holo');
  const v = judgeFoil(frames('reverse'), 'pokemon', ['normal', 'reverse']);
  console.log('     reverse scores:', JSON.stringify(v));

  // ---------------------------------------------------------------- live (real optcgapi data)
  if (process.argv.includes('--live')) {
    __setHttp(async (url) => {
      const r = await fetch(url);
      return r.status === 404 ? null : r.json();
    });
    const live = await onePieceCandidates({ code: 'OP05-119', rarity: 'SEC', name: null });
    eq('live OP05-119 has several printings', live.length >= 5, true);
    eq('live first is the base print', live[0].variant, undefined);
    console.log('     ' + live.map((c) => `${c.variant ?? 'base'} $${c.usd.foil}`).join(' | '));
    const st = await onePieceCandidates({ code: 'ST01-001', rarity: 'L', name: null });
    eq('live starter deck lookup', st.length > 0 && st[0].name.includes('Luffy'), true);
  }

  console.log(fail ? `\n${fail} FAILED` : '\nall passed');
  process.exit(fail ? 1 : 0);
})();
