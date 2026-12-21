// Run: npx tsx --tsconfig tools/tsconfig.test.json tools/test-match.ts
// End-to-end identification with OCR-style text and a fake Scryfall that holds several printings.
import { cluesFrom } from '../src/scan/parse';
import { identify, __setFetcher } from '../src/scan/match';

const card = (o: any) => ({ finishes: ['nonfoil', 'foil'], prices: { usd: '1.00' }, image_uris: { normal: 'x' }, type_line: 'X', colors: [], cmc: 1, frame: '2015', ...o });
const DB = [
  card({ id: 'tithe-cmm', name: 'Smothering Tithe', set: 'cmm', collector_number: '57', artist: 'Mark Behm', released_at: '2023-08-04', border_color: 'black', rarity: 'mythic' }),
  card({ id: 'tithe-rna', name: 'Smothering Tithe', set: 'rna', collector_number: '22', artist: 'Mark Behm', released_at: '2019-01-25', border_color: 'black', rarity: 'rare' }),
  card({ id: 'cs-dsc', name: 'Counterspell', set: 'dsc', collector_number: '114', artist: 'Zack Stella', released_at: '2024-09-27', border_color: 'black' }),
  card({ id: 'cs-4ed', name: 'Counterspell', set: '4ed', collector_number: '65', artist: 'Mark Poole', released_at: '1995-04-01', border_color: 'white', frame: '1993' }),
  card({ id: 'cs-tmp', name: 'Counterspell', set: 'tmp', collector_number: '57', artist: 'Stephen Daniele', released_at: '1997-10-14', border_color: 'black', frame: '1997' }),
  card({ id: 'delver-inr', name: 'Delver of Secrets // Insectile Aberration', set: 'inr', collector_number: '60', artist: 'Nils Hamm', released_at: '2025-01-24', border_color: 'black' }),
  card({ id: 'elves-fdn', name: 'Llanowar Elves', set: 'fdn', collector_number: '227', artist: 'Kev Walker', released_at: '2024-11-15', border_color: 'black' }),
  card({ id: 'elves-4ed', name: 'Llanowar Elves', set: '4ed', collector_number: '253', artist: 'Anson Maddocks', released_at: '1995-04-01', border_color: 'white', frame: '1993' }),
  card({ id: 'elves-m19', name: 'Llanowar Elves', set: 'm19', collector_number: '314', artist: 'Chris Rahn', released_at: '2018-07-13', border_color: 'black' }),
  card({ id: 'ench-alt', name: 'Enchantment Alteration', set: 'mir', collector_number: '60', artist: 'Kaja Foglio', released_at: '1996-10-08', border_color: 'black', frame: '1993' }),
];
const fuzzy = (q: string) => {
  const n = q.toLowerCase().replace(/[^a-z]/g, '');
  return DB.find((c) => c.name.toLowerCase().replace(/[^a-z]/g, '').startsWith(n.slice(0, 8)) || c.name.toLowerCase().includes(q.toLowerCase().split(' ')[0]));
};
let calls = 0;
__setFetcher(async (path: string) => {
  calls++;
  const u = decodeURIComponent(path);
  let m;
  if ((m = u.match(/^\/cards\/([a-z0-9]+)\/([0-9a-z]+)$/))) {
    const c = DB.find((x) => x.set === m![1] && x.collector_number === m![2]);
    if (!c) throw new Error('404');
    return c;
  }
  if ((m = u.match(/named\?fuzzy=(.+)$/))) {
    const c = fuzzy(m[1]);
    if (!c) throw new Error('404');
    return c;
  }
  if ((m = u.match(/named\?exact=(.+)$/))) return DB.find((x) => x.name === m![1]);
  if ((m = u.match(/autocomplete\?q=(.+)$/))) return { data: [] };
  if ((m = u.match(/search\?q=!"(.+?)" game:paper/))) return { data: DB.filter((x) => x.name === m![1]), has_more: false };
  throw new Error('unhandled ' + u);
});

let fail = 0;
async function t(label: string, title: string[], footer: string[], border: 'white' | 'black' | null, wantId: string | null, wantConf?: string) {
  const r = await identify(cluesFrom(title, footer), border);
  const got = r ? r.key : null;
  const ok = got === wantId && (!wantConf || r?.confidence === wantConf);
  if (!ok) fail++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}: ${got} ${r?.confidence ?? ''}${ok ? '' : `  (want ${wantId} ${wantConf ?? ''})`}`);
}

(async () => {
  await t('modern exact (Tithe CMM)', ['Smothering Tithe 3'], ['M 0057', 'CMM • EN ✎ Mark Behm'], 'black', 'tithe-cmm', 'exact');
  await t('older reprint by number (Tithe RNA)', ['Smothering Tithe'], ['022/259 R', 'RNA • EN Mark Behm'], 'black', 'tithe-rna', 'exact');
  await t('2023 footer (Counterspell DSC)', ['Counterspell'], ['U 0114', 'DSC • EN ✎ ZACK STELLA'], 'black', 'cs-dsc', 'exact');
  await t('set OCR mix-up D5C→DSC', ['Counterspell'], ['U 0114 D5C • EN'], null, 'cs-dsc', 'exact');
  await t('DFC with icon noise', ['O Delver of Secrets'], ['C 0060', 'INR • EN ✎ Nils Hamm'], 'black', 'delver-inr', 'exact');
  await t('white-border 4th Ed Elves (artist + year + border)', ['Llanowar Elves'], ['Illus. Anson Maddocks', '™ & © 1995 Wizards of the Coast'], 'white', 'elves-4ed', 'exact');
  await t('white-border Counterspell, artist unreadable', ['Counterspell'], ['© 1995 Wizards'], 'white', 'cs-4ed');
  await t('black-border old Counterspell (Tempest)', ['Counterspell'], ['Illus. Stephen Daniele', '© 1997 Wizards'], 'black', 'cs-tmp', 'exact');
  await t('number unreadable, set read (Elves M19)', ['Llanowar Elves'], ['M19 • EN Chris Rahn'], 'black', 'elves-m19', 'exact');
  await t('wrong number but title disagrees → falls back to name', ['Llanowar Elves'], ['C 0057', 'CMM • EN'], 'black', 'elves-fdn');
  await t('type line read instead of title → rejected', ['Enchantment'], [], null, null);
  await t('nothing readable', ['@', '3'], ['.'], null, null);
  const before = calls;
  await t('cache: same card again costs no lookups', ['Smothering Tithe 3'], ['M 0057', 'CMM • EN'], 'black', 'tithe-cmm', 'exact');
  console.log(`   lookups for repeat: ${calls - before}`);
  console.log(fail ? `\n${fail} FAILED` : '\nall passed');
  process.exit(fail ? 1 : 0);
})();
