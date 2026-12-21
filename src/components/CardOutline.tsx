import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Circle, Polygon, Polyline } from 'react-native-svg';
import { Txt } from './ui';
import type { Quad } from '../scan/layout';

/**
 * The outline that hugs the card the camera has found.
 *  - It glides to each new position instead of jumping.
 *  - A bright line runs around the edge as the read progresses
 *    (found → locked → reading → matched), so you can see it getting closer.
 *  - When the card is identified it goes solid, flashes and shows the name.
 */
export const SCAN_BLUE = '#4DA8FF';

interface Props {
  quad: Quad | null;
  /** 0..1, how far along the read is */
  progress: number;
  /** solid + glow once matched */
  done: boolean;
  label?: string | null;
}

const perimeterPts = (q: Quad) => `${q[0]},${q[1]} ${q[2]},${q[3]} ${q[4]},${q[5]} ${q[6]},${q[7]} ${q[0]},${q[1]}`;
const perimeter = (q: Quad) =>
  Math.hypot(q[2] - q[0], q[3] - q[1]) + Math.hypot(q[4] - q[2], q[5] - q[3]) + Math.hypot(q[6] - q[4], q[7] - q[5]) + Math.hypot(q[0] - q[6], q[1] - q[7]);

export function CardOutline({ quad, progress, done, label }: Props) {
  const [shown, setShown] = useState<Quad | null>(quad);
  const [prog, setProg] = useState(progress);
  const from = useRef<Quad | null>(quad);
  const progFrom = useRef(progress);
  const raf = useRef<number | null>(null);
  const flash = useRef(new Animated.Value(0)).current;

  // glide the outline and the progress line together
  useEffect(() => {
    if (raf.current) cancelAnimationFrame(raf.current);
    if (!quad) {
      setShown(null);
      from.current = null;
      return;
    }
    const start = from.current ?? quad;
    const p0 = progFrom.current;
    const t0 = Date.now();
    const D = 160;
    const step = () => {
      const k = Math.min(1, (Date.now() - t0) / D);
      const e = 1 - (1 - k) * (1 - k);
      const q = quad.map((v, i) => start[i] + (v - start[i]) * e);
      from.current = q;
      progFrom.current = p0 + (progress - p0) * e;
      setShown(q);
      setProg(progFrom.current);
      if (k < 1) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => {
      if (raf.current) cancelAnimationFrame(raf.current);
    };
  }, [quad?.map((v) => Math.round(v)).join(','), progress]);

  useEffect(() => {
    if (!done) return;
    flash.setValue(1);
    Animated.timing(flash, { toValue: 0, duration: 520, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }, [done, label]);

  if (!shown) return null;
  const pts = `${shown[0]},${shown[1]} ${shown[2]},${shown[3]} ${shown[4]},${shown[5]} ${shown[6]},${shown[7]}`;
  const per = perimeter(shown);
  const lx = Math.min(shown[0], shown[6]);
  const ly = Math.min(shown[1], shown[3]);
  const cx = (shown[0] + shown[2] + shown[4] + shown[6]) / 4;
  const cy = (shown[1] + shown[3] + shown[5] + shown[7]) / 4;
  const w = Math.hypot(shown[2] - shown[0], shown[3] - shown[1]);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg style={StyleSheet.absoluteFill}>
        {/* faint full outline */}
        <Polygon points={pts} fill={done ? 'rgba(77,168,255,0.12)' : 'rgba(77,168,255,0.04)'} stroke={SCAN_BLUE} strokeOpacity={done ? 0.35 : 0.28} strokeWidth={done ? 12 : 6} strokeLinejoin="round" />
        <Polygon points={pts} fill="none" stroke={SCAN_BLUE} strokeOpacity={done ? 1 : 0.5} strokeWidth={done ? 3 : 1.5} strokeLinejoin="round" strokeDasharray={done ? undefined : '8 6'} />
        {/* progress: a bright line that runs around the card as the read gets closer */}
        {!done && prog > 0.01 ? (
          <Polyline points={perimeterPts(shown)} fill="none" stroke="#FFFFFF" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={`${per * prog} ${per}`} />
        ) : null}
        {[0, 2, 4, 6].map((i) => (
          <Circle key={i} cx={shown[i]} cy={shown[i + 1]} r={done ? 5 : 2.5 + prog * 2.5} fill={SCAN_BLUE} />
        ))}
      </Svg>
      {/* match flash: a burst of light from the middle of the card */}
      <Animated.View
        style={{
          position: 'absolute',
          left: cx - w * 0.6,
          top: cy - w * 0.6,
          width: w * 1.2,
          height: w * 1.2,
          borderRadius: w,
          backgroundColor: SCAN_BLUE,
          opacity: flash.interpolate({ inputRange: [0, 1], outputRange: [0, 0.45] }),
          transform: [{ scale: flash.interpolate({ inputRange: [0, 1], outputRange: [1.4, 0.3] }) }],
        }}
      />
      {label ? (
        <View style={[s.chip, { left: Math.max(6, lx), top: Math.max(4, ly - 30), opacity: done ? 1 : 0.85 }]}>
          <Txt v="bodyBold" numberOfLines={1} color="#fff" style={{ fontSize: 13 }}>
            {done ? label : `${label}…`}
          </Txt>
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  chip: { position: 'absolute', maxWidth: 260, backgroundColor: SCAN_BLUE, borderRadius: 5, paddingHorizontal: 9, paddingVertical: 4 },
});
