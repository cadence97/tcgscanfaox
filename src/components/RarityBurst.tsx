import React, { useEffect, useRef } from 'react';
import { Animated, Easing } from 'react-native';
import Svg, { Circle, Defs, G, Path, RadialGradient, Stop } from 'react-native-svg';

/** A coloured bloom with light rays behind a freshly revealed drop. */
export default function RarityBurst({ color, size, strength = 1 }: { color: string; size: number; strength?: number }) {
  const a = useRef(new Animated.Value(0)).current;
  const spin = useRef(new Animated.Value(0)).current;
  const gid = useRef('rb' + Math.random().toString(36).slice(2, 7)).current;
  useEffect(() => {
    Animated.sequence([
      Animated.timing(a, { toValue: 1, duration: 260, easing: Easing.out(Easing.back(1.6)), useNativeDriver: true }),
      Animated.delay(900 * strength),
      Animated.timing(a, { toValue: 0.35, duration: 900, useNativeDriver: true }),
    ]).start();
    const l = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 9000, easing: Easing.linear, useNativeDriver: true }));
    l.start();
    return () => l.stop();
  }, []);
  const rays = Array.from({ length: 12 }, (_, i) => (i * 360) / 12);
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        width: size,
        height: size,
        opacity: a,
        transform: [{ scale: a.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }, { rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }],
      }}
    >
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Defs>
          <RadialGradient id={gid} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={color} stopOpacity={0.85} />
            <Stop offset="0.45" stopColor={color} stopOpacity={0.28} />
            <Stop offset="1" stopColor={color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <G opacity={0.55}>
          {rays.map((r) => (
            <Path key={r} d="M50 50 L47.6 2 L52.4 2 Z" fill={color} fillOpacity={0.35} transform={`rotate(${r} 50 50)`} />
          ))}
        </G>
        <Circle cx={50} cy={50} r={50} fill={`url(#${gid})`} />
      </Svg>
    </Animated.View>
  );
}
