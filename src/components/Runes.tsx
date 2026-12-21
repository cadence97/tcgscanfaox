import React from 'react';
import Svg, { Circle, G, Path } from 'react-native-svg';

/**
 * Small HUD glyphs (the old rune names are kept as keys so every caller still works).
 * Clean, square-ended strokes on a 28 x 28 grid: scanner marks, not magic.
 *   othala  → card stack (collection)   tiwaz → cards fanned (decks)
 *   perthro → chat bubble (ask AI)      mannaz → person (profile)
 *   kenaz   → flame (streak)            others → simple marks
 */
export const RUNE_PATHS: Record<string, string> = {
  othala: 'M6 8 H20 V24 H6 Z M9 5 H23 V21',
  tiwaz: 'M5 9 L15 6 L18 22 L8 25 Z M15 6 L23 9 L20 24',
  perthro: 'M5 6 H23 V18 H13 L8 23 V18 H5 Z',
  mannaz: 'M14 4 A5 5 0 1 1 13.9 4 M5 25 C6 18 22 18 23 25',
  fehu: 'M7 21 L12 14 L16 18 L22 8 M18 8 H22 V12',
  ansuz: 'M6 14 H22 M14 6 V22',
  kenaz: 'M14 3 C19 9 21 13 21 17 A7 7 0 0 1 7 17 C7 13 10 11 11 7 C12 10 13 11 14 12 C15 9 15 6 14 3 Z',
  sowilo: 'M16 3 L8 15 H14 L12 25 L20 12 H14 Z',
  algiz: 'M4 10 V4 H10 M18 4 H24 V10 M24 18 V24 H18 M10 24 H4 V18',
  ingwaz: 'M14 4 L24 14 L14 24 L4 14 Z',
};

export function Rune({ name, size = 26, color, weight = 2.1, glow }: { name: keyof typeof RUNE_PATHS | string; size?: number; color: string; weight?: number; glow?: string }) {
  const d = RUNE_PATHS[name] ?? RUNE_PATHS.othala;
  return (
    <Svg width={size} height={size} viewBox="0 0 28 28">
      {glow ? <Path d={d} stroke={glow} strokeWidth={weight * 3.2} strokeOpacity={0.22} strokeLinecap="round" strokeLinejoin="round" fill="none" /> : null}
      <Path d={d} stroke={color} strokeWidth={weight} strokeLinecap="square" strokeLinejoin="round" fill="none" />
    </Svg>
  );
}

/** Little four-point sparkle used instead of emoji. */
export function Sparkle({ size = 12, color }: { size?: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 20 20">
      <Path d="M10 0.5 C10.8 7 13 9.2 19.5 10 C13 10.8 10.8 13 10 19.5 C9.2 13 7 10.8 0.5 10 C7 9.2 9.2 7 10 0.5 Z" fill={color} />
    </Svg>
  );
}

/** Viewfinder corner bracket, drawn for top-left; rotate for the others. */
export function Corner({ size = 30, color }: { size?: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 30 30">
      <Path d="M2.5 26 L2.5 2.5 L26 2.5" stroke={color} strokeWidth={3} strokeLinecap="square" fill="none" />
      <Path d="M8 14 L8 8 L14 8" stroke={color} strokeWidth={1} strokeOpacity={0.5} fill="none" />
    </Svg>
  );
}

/** Thin divider with a short bold bar in the middle. */
export function Flourish({ width = 180, color }: { width?: number; color: string }) {
  const m = width / 2;
  return (
    <Svg width={width} height={12} viewBox={`0 0 ${width} 12`}>
      <Path d={`M0 6 L${m - 14} 6`} stroke={color} strokeWidth={0.8} strokeOpacity={0.7} />
      <Path d={`M${m + 14} 6 L${width} 6`} stroke={color} strokeWidth={0.8} strokeOpacity={0.7} />
      <G>
        <Path d={`M${m - 8} 6 L${m + 8} 6`} stroke={color} strokeWidth={2.4} strokeLinecap="square" />
      </G>
    </Svg>
  );
}

/** Colour pip used in deck stats. */
export function Pip({ color, size = 12 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 12 12">
      <Circle cx={6} cy={6} r={5.2} fill={color} stroke="#000" strokeOpacity={0.45} strokeWidth={0.8} />
      <Circle cx={4.3} cy={4.2} r={1.6} fill="#fff" fillOpacity={0.35} />
    </Svg>
  );
}
