import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

/**
 * Tab icons on a 32 x 32 grid: clean strokes, square ends. Active state: thicker line,
 * soft glow, the inner detail filled. (Export names kept from 1.x.)
 */
type P = { size?: number; color: string; glow?: string; on?: boolean };

function Wrap({ size = 28, glow, children, d }: { size?: number; glow?: string; children: React.ReactNode; d: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32">
      {glow ? <Path d={d} stroke={glow} strokeOpacity={0.22} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" fill="none" /> : null}
      {children}
    </Svg>
  );
}

/** Collection: a storage box of cards. */
const BOX = 'M5 12 H27 V27 H5 Z M8 12 V7 H24 V12';
export function TomeIcon({ size, color, glow, on }: P) {
  return (
    <Wrap size={size} glow={glow} d={BOX}>
      <Path d={BOX} stroke={color} strokeWidth={on ? 2.2 : 1.8} strokeLinejoin="round" fill="none" />
      <Path d="M11 9.5 H21" stroke={color} strokeWidth={1.2} strokeOpacity={0.7} />
      <Rect x={12} y={17} width={8} height={3.2} rx={1} fill={color} fillOpacity={on ? 1 : 0.6} />
    </Wrap>
  );
}

/** Decks: three cards fanned out. */
const FAN = 'M5.3 11.4 L12.6 7.9 L17.6 21.4 L10.3 24.9 Z M11.4 8.1 L18.9 6.4 L21.6 20.6 L14.2 22.3 Z';
export function FanIcon({ size, color, glow, on }: P) {
  return (
    <Wrap size={size} glow={glow} d={FAN}>
      <Path d={FAN} stroke={color} strokeWidth={1.4} strokeOpacity={0.75} strokeLinejoin="round" fill="none" />
      <Path d="M16.4 6.7 L24.4 7.3 L23.6 25.8 L15.6 25.2 Z" stroke={color} strokeWidth={on ? 2.2 : 1.8} strokeLinejoin="round" fill={on ? color : '#00000055'} fillOpacity={on ? 0.18 : 1} />
      <Circle cx={20} cy={16.3} r={2} fill={color} fillOpacity={on ? 1 : 0.7} />
    </Wrap>
  );
}

/** Ask AI: a chat bubble with a spark. */
const BUBBLE = 'M4.5 7 H27.5 V22 H14 L8 27 V22 H4.5 Z';
export function EyeIcon({ size, color, glow, on }: P) {
  return (
    <Wrap size={size} glow={glow} d={BUBBLE}>
      <Path d={BUBBLE} stroke={color} strokeWidth={on ? 2.2 : 1.8} strokeLinejoin="round" fill={on ? color : 'none'} fillOpacity={0.12} />
      <Path d="M16 9.8 C16.5 12.8 17.7 14 20.7 14.5 C17.7 15 16.5 16.2 16 19.2 C15.5 16.2 14.3 15 11.3 14.5 C14.3 14 15.5 12.8 16 9.8 Z" fill={color} fillOpacity={on ? 1 : 0.75} />
    </Wrap>
  );
}

/** Profile: a person. */
const PERSON = 'M16 4.5 A5.5 5.5 0 1 1 15.99 4.5 Z M5.5 27.5 C6.5 20 25.5 20 26.5 27.5';
export function HatIcon({ size, color, glow, on }: P) {
  return (
    <Wrap size={size} glow={glow} d={PERSON}>
      <Path d={PERSON} stroke={color} strokeWidth={on ? 2.2 : 1.8} strokeLinecap="round" strokeLinejoin="round" fill={on ? color : 'none'} fillOpacity={0.14} />
    </Wrap>
  );
}

/** Scan: a card inside viewfinder brackets. */
const FINDER = 'M4 10 V4 H10 M22 4 H28 V10 M28 22 V28 H22 M10 28 H4 V22';
export function CrystalIcon({ size, color, glow, on }: P) {
  return (
    <Wrap size={size} glow={glow} d={FINDER}>
      <Path d={FINDER} stroke={color} strokeWidth={on ? 2.4 : 2} strokeLinecap="square" fill="none" />
      <Rect x={10.5} y={8.5} width={11} height={15} rx={1.5} stroke={color} strokeWidth={1.5} fill={on ? color : 'none'} fillOpacity={0.2} />
      <Path d="M8 16 H24" stroke={color} strokeWidth={1.2} strokeOpacity={on ? 1 : 0.6} />
    </Wrap>
  );
}
