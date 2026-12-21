import React, { useEffect, useRef } from 'react';
import { Animated, Easing } from 'react-native';
import Svg, { Circle, G, Path } from 'react-native-svg';
import { Theme } from '../theme';

/**
 * A scanner reticle drawn faintly behind the card frame: tick ring and crosshair.
 * It idles at low opacity and lights up and speeds up while a scan is being read.
 */
export default function MagicCircle({ t, size, active }: { t: Theme; size: number; active: boolean }) {
  const spin = useRef(new Animated.Value(0)).current;
  const fast = useRef(new Animated.Value(0)).current;
  const glow = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const l = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 60000, easing: Easing.linear, useNativeDriver: true }));
    l.start();
    return () => l.stop();
  }, []);

  useEffect(() => {
    Animated.timing(glow, { toValue: active ? 1 : 0, duration: active ? 180 : 600, useNativeDriver: true }).start();
    if (!active) return;
    fast.setValue(0);
    const l = Animated.loop(Animated.timing(fast, { toValue: 1, duration: 1800, easing: Easing.linear, useNativeDriver: true }));
    l.start();
    return () => l.stop();
  }, [active]);

  const outer = Animated.add(spin, fast).interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'], extrapolate: 'extend' });
  const inner = Animated.add(spin, fast).interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-540deg'], extrapolate: 'extend' });
  const opacity = glow.interpolate({ inputRange: [0, 1], outputRange: [0.16, 0.75] });
  const scale = glow.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1.04] });


  return (
    <Animated.View pointerEvents="none" style={{ position: 'absolute', width: size, height: size, opacity, transform: [{ scale }] }}>
      <Animated.View style={{ position: 'absolute', width: size, height: size, transform: [{ rotate: outer }] }}>
        <Svg width={size} height={size} viewBox="0 0 100 100">
          <Circle cx={50} cy={50} r={48} stroke={t.accent} strokeWidth={0.4} fill="none" />
          <Circle cx={50} cy={50} r={44.5} stroke={t.accent} strokeWidth={0.25} fill="none" />
          {Array.from({ length: 48 }, (_, i) => {
            const a = (i / 48) * Math.PI * 2;
            const r0 = i % 4 === 0 ? 45 : 46.6;
            return <Path key={i} d={`M${50 + Math.cos(a) * r0} ${50 + Math.sin(a) * r0} L${50 + Math.cos(a) * 48} ${50 + Math.sin(a) * 48}`} stroke={t.accent} strokeWidth={i % 4 === 0 ? 0.6 : 0.3} />;
          })}
        </Svg>
      </Animated.View>
      <Animated.View style={{ position: 'absolute', width: size, height: size, transform: [{ rotate: inner }] }}>
        <Svg width={size} height={size} viewBox="0 0 100 100">
          {/* crosshair with a gap in the middle */}
          <Path d="M50 8 L50 36 M50 64 L50 92 M8 50 L36 50 M64 50 L92 50" stroke={t.accent} strokeWidth={0.35} fill="none" />
          <Circle cx={50} cy={50} r={30} stroke={t.accent} strokeWidth={0.3} strokeDasharray="0.8 1.6" fill="none" />
          <Circle cx={50} cy={50} r={15} stroke={t.accent} strokeWidth={0.3} fill="none" />
        </Svg>
      </Animated.View>
    </Animated.View>
  );
}
