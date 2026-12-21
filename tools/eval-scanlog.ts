// Real-world scanner accuracy from the app's scan log (Profile → Scan log → Export CSV).
// Run: npx tsx tools/eval-scanlog.ts scanlog.csv
//
//   accuracy  = scans you kept as the scanner left them (no printing / language change)
//   check rate= scans the scanner flagged as unsure
//   refined   = scans the detail look corrected by itself
//   speed     = time from the card appearing to it being added
// broken down by game and by how the card was found (picture / text / printed code),
// then every scan you corrected, so the matcher can be tuned on real cards.
import { readFileSync } from 'node:fs';

function parseCSV(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') (cell += '"'), i++;
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') row.push(cell), (cell = '');
    else if (ch === '\n') row.push(cell), rows.push(row), (row = []), (cell = '');
    else if (ch !== '\r') cell += ch;
  }
  if (cell || row.length) row.push(cell), rows.push(row);
  const [head, ...body] = rows;
  return body.filter((r) => r.length > 1).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

const file = process.argv[2];
if (!file) {
  console.log('usage: npx tsx tools/eval-scanlog.ts scanlog.csv');
  process.exit(1);
}
const log = parseCSV(readFileSync(file, 'utf8'));
const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1)}%` : '—');
const q = (xs: number[], p: number) => (xs.length ? xs.sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(p * xs.length))] : 0);

function report(label: string, rows: Record<string, string>[]) {
  if (!rows.length) return;
  const wrongCard = rows.filter((r) => r.correctedTo).length;
  const wrongLang = rows.filter((r) => r.correctedLang).length;
  const wrongFoil = rows.filter((r) => r.correctedFoil).length;
  const checks = rows.filter((r) => r.needsCheck === 'true').length;
  const checkedAndWrong = rows.filter((r) => r.needsCheck === 'true' && r.correctedTo).length;
  const silentWrong = rows.filter((r) => r.needsCheck !== 'true' && r.correctedTo).length;
  const refined = rows.filter((r) => r.refinedTo).length;
  const ms = rows.map((r) => +r.ms).filter((x) => x > 0);
  console.log(
    `${label.padEnd(22)} n=${String(rows.length).padStart(4)}  right printing ${pct(rows.length - wrongCard, rows.length).padStart(6)}  ` +
      `wrong without a check flag ${pct(silentWrong, rows.length).padStart(5)}  flagged ${pct(checks, rows.length).padStart(5)} (of those wrong ${pct(checkedAndWrong, checks)})  ` +
      `language ${pct(rows.length - wrongLang, rows.length)}  foil ${pct(rows.length - wrongFoil, rows.length)}  self-corrected ${refined}  ` +
      `speed p50 ${(q(ms, 0.5) / 1000).toFixed(2)}s p90 ${(q(ms, 0.9) / 1000).toFixed(2)}s`
  );
}

report('all', log);
for (const g of [...new Set(log.map((r) => r.game))]) report(`game: ${g}`, log.filter((r) => r.game === g));
for (const h of [...new Set(log.map((r) => r.how))]) report(`found by: ${h}`, log.filter((r) => r.how === h));
const glary = log.filter((r) => +r.glare >= 0.12);
report('glare ≥ 12%', glary);
report('promo marks seen', log.filter((r) => r.marks));

const fixes = log.filter((r) => r.correctedTo || r.correctedLang || r.correctedFoil);
if (fixes.length) {
  console.log(`\n${fixes.length} scans you corrected:`);
  for (const r of fixes)
    console.log(
      `  ${r.game} ${r.how.padEnd(7)} picked ${r.name} (${r.set} ${r.number}${r.variant ? `, ${r.variant}` : ''}${r.lang && r.lang !== 'en' ? `, ${r.lang}` : ''})` +
        (r.correctedName ? ` → ${r.correctedName}` : '') +
        (r.correctedLang ? ` → language ${r.correctedLang}` : '') +
        (r.correctedFoil ? ` → foil ${r.correctedFoil}` : '') +
        `  [picture d=${r.d || '—'}, close=${r.close}, check=${r.needsCheck}, marks=${r.marks || '—'}, sharp=${r.sharp || '—'}, glare=${r.glare || '—'}]`
    );
}
