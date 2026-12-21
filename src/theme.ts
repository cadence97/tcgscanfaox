import { useStore } from './store';
import { activeSource, currencyOf, SYMBOL } from './services/priceSources';
import { usdToNzd } from './services/fx';

export type ThemeId = 'faox' | 'mtg' | 'pokemon' | 'onepiece' | 'riftbound';

/** Animated background (kept for later themes; none of the built-in themes use one). */
export type ThemeFx = 'trippy' | 'storm' | 'missiles' | 'oil' | 'void';

export interface Theme {
  id: ThemeId;
  name: string;
  flavor: string;
  bg: string; // page
  bg2: string; // top of the vignette
  panel: string; // cards / sheets
  panelHi: string; // raised edge highlight
  line: string; // hairlines
  ink: string; // main text
  faded: string; // secondary text
  dim: string; // tertiary
  accent: string; // active state, scanner frame
  accent2: string; // secondary accent
  value: string; // money
  good: string;
  bad: string;
  orb: [string, string, string]; // scan button: core, mid, edge
  grain: number; // texture opacity
  display: 'Oxanium'; // heading face
  fx?: ThemeFx;
}

/**
 * TCGScanFaox is the default (black and orange). Each game has its own colours too,
 * so a shop scanning one game all day can match it.
 */
export const THEMES: Record<ThemeId, Theme> = {
  faox: {
    id: 'faox',
    name: 'TCGScanFaox',
    flavor: 'Black and orange. The house colours.',
    bg: '#0A0A0A',
    bg2: '#161009',
    panel: '#141414',
    panelHi: '#262019',
    line: '#2E2A26',
    ink: '#F4F1EC',
    faded: '#A9A29A',
    dim: '#6B655E',
    accent: '#FF7A1A',
    accent2: '#FFB061',
    value: '#FFB547',
    good: '#5FD08A',
    bad: '#FF5A4E',
    orb: ['#FFE3C2', '#FF7A1A', '#3A1400'],
    grain: 0.25,
    display: 'Oxanium',
  },
  mtg: {
    id: 'mtg',
    name: 'Magic',
    flavor: 'Deep black with gold, like a card back under a lamp.',
    bg: '#0B0A08',
    bg2: '#17130C',
    panel: '#16130E',
    panelHi: '#2A2318',
    line: '#382D1E',
    ink: '#F1E7D4',
    faded: '#B1A084',
    dim: '#726651',
    accent: '#D9A441',
    accent2: '#9C5B2C',
    value: '#EBC46A',
    good: '#8FCB7A',
    bad: '#D9644F',
    orb: ['#FFF2D6', '#C98A2E', '#2A1A05'],
    grain: 0.3,
    display: 'Oxanium',
  },
  pokemon: {
    id: 'pokemon',
    name: 'Pokémon',
    flavor: 'Electric yellow on midnight blue.',
    bg: '#070B18',
    bg2: '#0E1630',
    panel: '#0F1730',
    panelHi: '#1C2A52',
    line: '#24345F',
    ink: '#EEF2FF',
    faded: '#9EAACB',
    dim: '#5E6A8C',
    accent: '#FFCB05',
    accent2: '#3D7DCA',
    value: '#FFD94A',
    good: '#6BD49A',
    bad: '#FF5C5C',
    orb: ['#FFF7CC', '#FFCB05', '#1B2F6B'],
    grain: 0.2,
    display: 'Oxanium',
  },
  onepiece: {
    id: 'onepiece',
    name: 'One Piece',
    flavor: 'Straw-hat red on deep sea navy.',
    bg: '#0A0C12',
    bg2: '#141826',
    panel: '#131724',
    panelHi: '#232B42',
    line: '#2C3550',
    ink: '#F6EFE4',
    faded: '#AFA796',
    dim: '#6C6A66',
    accent: '#E63B2E',
    accent2: '#F2C14E',
    value: '#F2C14E',
    good: '#6CCB8F',
    bad: '#FF6B5B',
    orb: ['#FFE1D6', '#E63B2E', '#3A0A06'],
    grain: 0.25,
    display: 'Oxanium',
  },
  riftbound: {
    id: 'riftbound',
    name: 'Riftbound',
    flavor: 'Hextech teal and violet.',
    bg: '#060B0E',
    bg2: '#0C1820',
    panel: '#0E181F',
    panelHi: '#19303B',
    line: '#1F3A47',
    ink: '#E6F7FA',
    faded: '#93B5BF',
    dim: '#587680',
    accent: '#3FD4E0',
    accent2: '#9B6BFF',
    value: '#E8C766',
    good: '#6BE0A5',
    bad: '#FF6E7A',
    orb: ['#E0FDFF', '#21B8C9', '#0A1E3A'],
    grain: 0.25,
    display: 'Oxanium',
  },
};

export const THEME_ORDER: ThemeId[] = ['faox', 'mtg', 'pokemon', 'onepiece', 'riftbound'];

export function useTheme(): Theme {
  const id = useStore((s) => s.settings.theme);
  return THEMES[id] ?? THEMES.faox;
}

/** Font family names registered in App.tsx */
// (key names kept from 1.x so every screen picks up the new faces without edits)
export const F = {
  cinzel: 'Oxanium_700Bold',
  cinzelBlack: 'Oxanium_800ExtraBold',
  fell: 'Oxanium_600SemiBold',
  fellItalic: 'AlegreyaSans_400Regular_Italic',
  body: 'AlegreyaSans_400Regular',
  bodyMed: 'AlegreyaSans_500Medium',
  bodyBold: 'AlegreyaSans_700Bold',
  bodyBlack: 'AlegreyaSans_800ExtraBold',
};

export const displayFont = (_t: Theme, heavy = false) => (heavy ? F.cinzelBlack : F.cinzel);

export const RARITY_COLOR: Record<string, string> = {
  common: '#BDB6A8',
  uncommon: '#A9C2D3',
  rare: '#E3BC5A',
  mythic: '#E8743A',
  special: '#B48AE0',
  bonus: '#B48AE0',
};

export const MANA_COLOR: Record<string, string> = {
  W: '#F4ECCF',
  U: '#4F9AD6',
  B: '#8B7D8F',
  R: '#E35B44',
  G: '#4AA86E',
  C: '#B3AC9F',
};

let showNzd = true;
/** kept in sync with Settings.showNzd by the store */
export const setShowNzd = (v: boolean) => (showNzd = v);

/** Formats in the active source's currency: $12.50, €11.20, tix 3.10 */
export function money(n: number | null | undefined, digits = 2) {
  if (n == null || isNaN(n)) return '—';
  if (showNzd && currencyOf(activeSource()) === 'USD') {
    const v = n * usdToNzd();
    return `${v < 0 ? '-' : ''}NZ$${Math.abs(v).toFixed(digits)}`;
  }
  const sign = n < 0 ? '-' : '';
  return `${sign}${SYMBOL[currencyOf(activeSource())]}${Math.abs(n).toFixed(digits)}`;
}

/** hex + alpha helper: alpha('#aabbcc', 0.2) */
export function alpha(hex: string, a: number) {
  const v = Math.round(Math.max(0, Math.min(1, a)) * 255)
    .toString(16)
    .padStart(2, '0');
  return hex.length === 7 ? hex + v : hex;
}
