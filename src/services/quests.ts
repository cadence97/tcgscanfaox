/** Daily quests: 3 a day, same 3 for everyone on a given date, reset at local midnight. */
export type QuestStat = 'scans' | 'drops' | 'foils' | 'files' | 'fixes' | 'value';

export interface Quest {
  id: string;
  title: string;
  flavor: string;
  stat: QuestStat;
  goal: number;
  xp: number;
}

const SCAN_QUESTS: Quest[] = [
  { id: 'scan50', title: 'Scan 50 cards', flavor: 'A modest dig.', stat: 'scans', goal: 50, xp: 60 },
  { id: 'scan100', title: 'Scan 100 cards', flavor: 'Bring the long box.', stat: 'scans', goal: 100, xp: 120 },
];
const SIDE_QUESTS: Quest[] = [
  { id: 'drops2', title: 'Find 2 drops', flavor: 'Somewhere in there, surely.', stat: 'drops', goal: 2, xp: 50 },
  { id: 'drops5', title: 'Find 5 drops', flavor: 'A good lot, or a lucky one.', stat: 'drops', goal: 5, xp: 120 },
  { id: 'foil1', title: 'Pull a foil', flavor: 'Catch the light.', stat: 'foils', goal: 1, xp: 30 },
  { id: 'foil3', title: 'Pull 3 foils', flavor: 'Shiny things, three of them.', stat: 'foils', goal: 3, xp: 70 },
  { id: 'file1', title: 'File a pile', flavor: 'A tidy collection sells faster.', stat: 'files', goal: 1, xp: 25 },
  { id: 'fix1', title: 'Fix a misread', flavor: 'Even the scanner squints sometimes.', stat: 'fixes', goal: 1, xp: 20 },
  { id: 'value10', title: 'Pull $10 of cards', flavor: 'Pays for lunch.', stat: 'value', goal: 10, xp: 60 },
  { id: 'value25', title: 'Pull $25 of cards', flavor: 'Pays for the box.', stat: 'value', goal: 25, xp: 120 },
];

export const ALL_QUESTS = [...SCAN_QUESTS, ...SIDE_QUESTS];

export function dayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function yesterdayKey() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return dayKey(d);
}

/** tiny seeded RNG so a date always gives the same quests */
function rng(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

export function questsFor(day: string): Quest[] {
  const r = rng(day);
  const main = SCAN_QUESTS[Math.floor(r() * SCAN_QUESTS.length)];
  const pool = [...SIDE_QUESTS];
  const picks: Quest[] = [];
  while (picks.length < 2) {
    const q = pool.splice(Math.floor(r() * pool.length), 1)[0];
    // don't pair two quests on the same stat
    if (!picks.find((p) => p.stat === q.stat)) picks.push(q);
  }
  return [main, ...picks];
}

/** Streak bonus: +10% quest XP per streak day, capped at +70%. */
export const streakMult = (streak: number) => 1 + Math.min(streak, 7) * 0.1;
