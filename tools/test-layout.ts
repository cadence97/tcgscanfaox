/* Layout tests: which lines are the name and the footer, on straight and tilted cards. */
import { borderFrom, pickPictureSize, cardCoords, readRegions, rectQuad, textFits } from '../src/scan/layout';
import { cluesFrom } from '../src/scan/parse';
import { isNewer } from '../src/services/updates';
import type { VisionLine } from '../modules/scan-vision';

let fail = 0;
const ok = (name: string, cond: boolean, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`);
  if (!cond) fail++;
};

// a card 250 x 349 at (60, 80) in a 370 x 520 viewfinder, optionally tilted about its centre
function scene(deg: number) {
  const W = 250, H = 349, X = 60, Y = 80;
  const cx = X + W / 2, cy = Y + H / 2, a = (deg * Math.PI) / 180;
  const rot = (x: number, y: number) => [cx + (x - cx) * Math.cos(a) - (y - cy) * Math.sin(a), cy + (x - cx) * Math.sin(a) + (y - cy) * Math.cos(a)];
  const quad = [...rot(X, Y), ...rot(X + W, Y), ...rot(X + W, Y + H), ...rot(X, Y + H)];
  // text placed in card fractions, then rotated like the card; OCR boxes are axis-aligned
  const at = (t: string, u: number, v: number, wu: number, hv: number): VisionLine => {
    const [px, py] = rot(X + (u + wu / 2) * W, Y + (v + hv / 2) * H);
    return { t, x: px - (wu * W) / 2, y: py - (hv * H) / 2, w: wu * W, h: hv * H };
  };
  const lines = [
    at('Bloodthirsty Conqueror', 0.07, 0.045, 0.6, 0.04),
    at('3BB', 0.82, 0.045, 0.1, 0.035),
    at('Creature — Vampire Knight', 0.07, 0.57, 0.6, 0.035),
    at('Flying, deathtouch', 0.08, 0.64, 0.5, 0.03),
    at('Whenever an opponent loses life, you gain that much life.', 0.08, 0.69, 0.84, 0.03),
    at('5/5', 0.82, 0.88, 0.1, 0.035),
    at('0089 M', 0.05, 0.925, 0.2, 0.025),
    at('FDN • EN  Steve Prescott', 0.05, 0.952, 0.45, 0.025),
  ];
  return { quad, lines };
}

for (const deg of [0, 3.5, -4.5]) {
  const { quad, lines } = scene(deg);
  const r = readRegions(lines, quad);
  const clues = cluesFrom(r.title, r.footer);
  ok(`tilt ${deg}°: name`, clues.title === 'Bloodthirsty Conqueror', String(clues.title));
  ok(`tilt ${deg}°: set + number`, clues.set === 'FDN' && clues.number === '89', `${clues.set} ${clues.number}`);
  ok(`tilt ${deg}°: P/T and rules not in footer`, !r.footer.some((t) => t === '5/5' || t.startsWith('Whenever')), r.footer.join(' | '));
  ok(`tilt ${deg}°: outline agrees with text`, textFits(lines, quad));
}

// an outline stuck on the art box: the text is below it, so it must be rejected
{
  const { lines } = scene(0);
  const artBox = rectQuad({ x: 75, y: 100, w: 220, h: 300 * 0.62 });
  ok('art-box outline rejected', !textFits(lines, artBox));
}

// a card read through the fixed guide (no edges found) still works when the card is a bit off-centre
{
  const { lines } = scene(0);
  const guide = rectQuad({ x: 52, y: 70, w: 266, h: 372 });
  const c = cluesFrom(readRegions(lines, guide).title, readRegions(lines, guide).footer);
  ok('guide fallback reads name', c.title === 'Bloodthirsty Conqueror', String(c.title));
  ok('guide fallback reads number', c.number === '89', String(c.number));
}

// old card: no set line, artist line at the bottom; background text above the card ignored
{
  const q = rectQuad({ x: 60, y: 80, w: 250, h: 349 });
  const L = (t: string, x: number, y: number, w: number, h: number) => ({ t, x, y, w, h });
  const lines = [
    L('PLAYMAT STORE', 70, 20, 200, 18), // printed on the table, above the card
    L('Serra Angel', 82, 96, 120, 14),
    L('Illus. Douglas Shuler', 90, 405, 140, 9),
  ];
  const r = readRegions(lines, q);
  ok('old card: name, not the table text', cluesFrom(r.title, r.footer).title === 'Serra Angel', r.title.join('|'));
}

ok('point mapping inside', (() => { const { u, v } = cardCoords(rectQuad({ x: 0, y: 0, w: 100, h: 200 }), 50, 150); return Math.abs(u - 0.5) < 1e-9 && Math.abs(v - 0.75) < 1e-9; })());
ok('white border', borderFrom([231, 229, 222]) === 'white');
ok('black border', borderFrom([22, 20, 25]) === 'black');
ok('coloured frame is not a border', borderFrom([200, 60, 40]) === null);

ok('photo size: smallest 4:3 >= 1600', pickPictureSize(['4032x3024', '1920x1080', '2048x1536', '1600x1200', '640x480']) === '1600x1200');
ok('photo size: falls back to largest 4:3', pickPictureSize(['1280x960', '640x480', '1920x1080']) === '1280x960');
ok('photo size: none listed', pickPictureSize([]) === undefined);

ok('update: newer', isNewer('v1.3.0', '1.2.0') && isNewer('1.10.0', '1.9.9'));
ok('update: same or older', !isNewer('v1.2.0', '1.2.0') && !isNewer('1.1.9', '1.2.0'));

console.log(fail ? `\n${fail} FAILED` : '\nall layout tests passed');
process.exit(fail ? 1 : 0);
