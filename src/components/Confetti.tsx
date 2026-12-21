import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Dimensions, Easing, StyleSheet, View } from 'react-native';
import { ConfettiKind } from '../types';
import { MANA_COLOR, Theme } from '../theme';
import { Rune, Sparkle, RUNE_PATHS } from './Runes';

const { width: W, height: H } = Dimensions.get('window');
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(arr: T[]) => arr[Math.floor(Math.random() * arr.length)];
const RUNE_NAMES = Object.keys(RUNE_PATHS);

export const CONFETTI_INFO: Record<ConfettiKind, { name: string; blurb: string }> = {
  mana: { name: 'Colour Burst', blurb: 'Bright sparks pop out of the frame.' },
  runes: { name: 'Glyph Rain', blurb: 'Scanner marks drift down the screen.' },
  hoard: { name: 'Coin Shower', blurb: 'Gold coins tumbling from the top.' },
  sparks: { name: 'Forge Sparks', blurb: 'A fountain of embers from the anvil.' },
  starfall: { name: 'Starfall', blurb: 'Stars flare, twinkle and fall slow.' },
};

/** Which celebration plays for a tier when the setting is "auto". */
export const AUTO_CONFETTI: Record<string, ConfettiKind> = { rare: 'mana', epic: 'runes', legendary: 'hoard', jackpot: 'starfall' };

interface Props {
  kind: ConfettiKind;
  t: Theme;
  intensity?: number; // 1 = normal, 2 = jackpot
  onDone?: () => void;
}

/** One Animated.Value drives every particle on the native driver, so this stays cheap. */
export default function Confetti({ kind, t, intensity = 1, onDone }: Props) {
  const p = useRef(new Animated.Value(0)).current;
  const dur = kind === 'starfall' || kind === 'runes' ? 3200 : 2600;

  const parts = useMemo(() => build(kind, t, intensity), [kind, t.id, intensity]);

  useEffect(() => {
    Animated.timing(p, { toValue: 1, duration: dur, easing: Easing.linear, useNativeDriver: true }).start(() => onDone?.());
  }, []);

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {parts.map((part, i) => (
        <Animated.View key={i} style={[{ position: 'absolute', left: 0, top: 0 }, part.style(p)]}>
          {part.el}
        </Animated.View>
      ))}
    </View>
  );
}

type Part = { el: React.ReactNode; style: (p: Animated.Value) => any };

function build(kind: ConfettiKind, t: Theme, k: number): Part[] {
  const cx = W / 2;
  const cy = H * 0.36;
  const clamp = 'clamp' as const;

  if (kind === 'mana') {
    const cols = ['W', 'U', 'B', 'R', 'G'].map((c) => MANA_COLOR[c]);
    return Array.from({ length: Math.round(46 * k) }, () => {
      const a = rnd(0, Math.PI * 2);
      const d = rnd(90, 250) * (k > 1 ? 1.3 : 1);
      const s = rnd(9, 18);
      const c = pick(cols);
      return {
        el: (
          <View style={{ width: s, height: s, borderRadius: s, backgroundColor: c, borderWidth: 1, borderColor: '#0006' }}>
            <View style={{ position: 'absolute', left: s * 0.18, top: s * 0.14, width: s * 0.32, height: s * 0.32, borderRadius: s, backgroundColor: '#fff', opacity: 0.45 }} />
          </View>
        ),
        style: (p) => ({
          opacity: p.interpolate({ inputRange: [0, 0.75, 1], outputRange: [1, 1, 0] }),
          transform: [
            { translateX: p.interpolate({ inputRange: [0, 0.3, 1], outputRange: [cx, cx + Math.cos(a) * d, cx + Math.cos(a) * d * 1.15] }) },
            { translateY: p.interpolate({ inputRange: [0, 0.3, 1], outputRange: [cy, cy + Math.sin(a) * d, cy + Math.sin(a) * d + rnd(160, 300)] }) },
            { scale: p.interpolate({ inputRange: [0, 0.12, 0.3, 1], outputRange: [0.2, 1.25, 1, 0.7] }) },
          ],
        }),
      };
    });
  }

  if (kind === 'runes') {
    return Array.from({ length: Math.round(26 * k) }, () => {
      const s0 = rnd(0, 0.45);
      const x = rnd(10, W - 30);
      const sway = rnd(-40, 40);
      const size = rnd(16, 30);
      const col = Math.random() < 0.75 ? t.accent : t.value;
      return {
        el: <Rune name={pick(RUNE_NAMES)} size={size} color={col} glow={col} weight={2.4} />,
        style: (p) => ({
          opacity: p.interpolate({ inputRange: [s0, s0 + 0.1, 0.85, 1], outputRange: [0, 1, 0.9, 0], extrapolate: clamp }),
          transform: [
            { translateX: p.interpolate({ inputRange: [s0, (s0 + 1) / 2, 1], outputRange: [x, x + sway, x - sway * 0.5], extrapolate: clamp }) },
            { translateY: p.interpolate({ inputRange: [s0, 1], outputRange: [-40, H * rnd(0.6, 0.9)], extrapolate: clamp }) },
            { rotate: p.interpolate({ inputRange: [s0, 1], outputRange: ['0deg', `${rnd(-90, 90)}deg`], extrapolate: clamp }) },
          ],
        }),
      };
    });
  }

  if (kind === 'hoard') {
    return Array.from({ length: Math.round(42 * k) }, () => {
      const s0 = rnd(0, 0.35);
      const x = rnd(0, W - 20);
      const s = rnd(14, 22);
      const flips = Math.round(rnd(3, 6));
      const flipIn = Array.from({ length: flips * 2 + 1 }, (_, i) => s0 + ((1 - s0) * i) / (flips * 2));
      const flipOut = flipIn.map((_, i) => (i % 2 ? 0.15 : 1));
      return {
        el: (
          <View style={{ width: s, height: s, borderRadius: s, backgroundColor: '#E2B544', borderWidth: 1.5, borderColor: '#8C6412', alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: s * 0.58, height: s * 0.58, borderRadius: s, borderWidth: 1, borderColor: '#FFE59A' }} />
          </View>
        ),
        style: (p) => ({
          opacity: p.interpolate({ inputRange: [s0, s0 + 0.02, 0.9, 1], outputRange: [0, 1, 1, 0], extrapolate: clamp }),
          transform: [
            { translateX: p.interpolate({ inputRange: [s0, 1], outputRange: [x, x + rnd(-30, 30)], extrapolate: clamp }) },
            // accelerating fall
            { translateY: p.interpolate({ inputRange: [s0, s0 + (1 - s0) * 0.4, 1], outputRange: [-30, H * 0.22, H + 20], extrapolate: clamp }) },
            { scaleX: p.interpolate({ inputRange: flipIn, outputRange: flipOut, extrapolate: clamp }) },
          ],
        }),
      };
    });
  }

  if (kind === 'sparks') {
    const cols = ['#FFF1C2', '#FFD36B', '#F7A440', '#F0692A', '#E2452A'];
    const ox = cx;
    const oy = H * 0.74;
    return Array.from({ length: Math.round(64 * k) }, () => {
      const s0 = rnd(0, 0.25);
      const dx = rnd(-W * 0.5, W * 0.5);
      const up = -rnd(H * 0.25, H * 0.62);
      const ang = (Math.atan2(up, dx) * 180) / Math.PI + 90;
      return {
        el: <View style={{ width: rnd(2, 3.5), height: rnd(7, 14), borderRadius: 2, backgroundColor: pick(cols) }} />,
        style: (p) => ({
          opacity: p.interpolate({ inputRange: [s0, s0 + 0.05, 0.4, 0.5, 0.65, 1], outputRange: [0, 1, 0.5, 1, 0.3, 0], extrapolate: clamp }),
          transform: [
            { translateX: p.interpolate({ inputRange: [s0, 1], outputRange: [ox, ox + dx], extrapolate: clamp }) },
            { translateY: p.interpolate({ inputRange: [s0, s0 + (1 - s0) * 0.55, 1], outputRange: [oy, oy + up, oy + up * 0.75], extrapolate: clamp }) },
            { rotate: `${ang}deg` },
            { scale: p.interpolate({ inputRange: [s0, 1], outputRange: [1.2, 0.3], extrapolate: clamp }) },
          ],
        }),
      };
    });
  }

  // starfall
  const cols = ['#FFFFFF', t.accent, t.value, t.orb[0]];
  return Array.from({ length: Math.round(32 * k) }, () => {
    const a = rnd(0, Math.PI * 2);
    const d = rnd(60, 200);
    const size = rnd(10, 24);
    const tw = rnd(0, 0.2);
    return {
      el: <Sparkle size={size} color={pick(cols)} />,
      style: (p) => ({
        opacity: p.interpolate({ inputRange: [0, 0.08, 0.8, 1], outputRange: [0, 1, 1, 0] }),
        transform: [
          { translateX: p.interpolate({ inputRange: [0, 0.22, 1], outputRange: [cx, cx + Math.cos(a) * d, cx + Math.cos(a) * d + rnd(-20, 20)] }) },
          { translateY: p.interpolate({ inputRange: [0, 0.22, 1], outputRange: [cy, cy + Math.sin(a) * d, cy + Math.sin(a) * d + rnd(120, 260)] }) },
          { scale: p.interpolate({ inputRange: [0, 0.15, 0.3 + tw, 0.45 + tw, 0.6 + tw, 1], outputRange: [0, 1.4, 0.5, 1.1, 0.4, 0.8] }) },
          { rotate: p.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${rnd(-45, 45)}deg`] }) },
        ],
      }),
    };
  });
}
