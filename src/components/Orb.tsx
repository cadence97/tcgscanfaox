import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, Pressable, View } from 'react-native';
import Svg, { Circle, Defs, G, Path, RadialGradient, Stop } from 'react-native-svg';
import { Theme } from '../theme';

/**
 * The scan button. Layers, back to front:
 *   aura (breathes) → shockwave (on reveal) → tick ring (turns, races while scanning)
 *   → orbiting motes (spiral in while casting) → glass sphere with drifting mist
 *   → cast flash. The whole orb floats gently.
 * Everything runs on the native driver so it stays smooth on cheap phones.
 */
export default function Orb({ t, size = 120, casting = false, onPress, onLongPress, mini = false }: { t: Theme; size?: number; casting?: boolean; onPress?: () => void; onLongPress?: () => void; mini?: boolean }) {
  const spin = useRef(new Animated.Value(0)).current;
  const fast = useRef(new Animated.Value(0)).current;
  const breathe = useRef(new Animated.Value(0)).current;
  const bob = useRef(new Animated.Value(0)).current;
  const flash = useRef(new Animated.Value(0)).current;
  const pull = useRef(new Animated.Value(0)).current; // 0 idle → 1 casting
  const wave = useRef(new Animated.Value(0)).current;
  const press = useRef(new Animated.Value(1)).current;
  const gid = useRef('o' + Math.random().toString(36).slice(2, 7)).current;
  const wasCasting = useRef(false);

  // motes: each on its own ring, speed and direction
  const motes = useMemo(
    () =>
      Array.from({ length: mini ? 0 : 6 }, (_, i) => ({
        v: new Animated.Value(0),
        dur: 5200 + i * 1300,
        dir: i % 2 ? -1 : 1,
        r: 0.36 + (i % 3) * 0.045,
        size: 3 + (i % 3),
        phase: i / 6,
      })),
    [mini]
  );

  useEffect(() => {
    const loops = [
      Animated.loop(Animated.timing(spin, { toValue: 1, duration: mini ? 30000 : 22000, easing: Easing.linear, useNativeDriver: true })),
      Animated.loop(
        Animated.sequence([
          Animated.timing(breathe, { toValue: 1, duration: 2200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          Animated.timing(breathe, { toValue: 0, duration: 2200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        ])
      ),
      Animated.loop(
        Animated.sequence([
          Animated.timing(bob, { toValue: 1, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          Animated.timing(bob, { toValue: 0, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        ])
      ),
      ...motes.map((m) => {
        m.v.setValue(m.phase);
        return Animated.loop(Animated.timing(m.v, { toValue: m.phase + 1, duration: m.dur, easing: Easing.linear, useNativeDriver: true }));
      }),
    ];
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [motes]);

  useEffect(() => {
    if (casting) {
      wasCasting.current = true;
      fast.setValue(0);
      const l = Animated.loop(Animated.timing(fast, { toValue: 1, duration: 600, easing: Easing.linear, useNativeDriver: true }));
      l.start();
      Animated.spring(pull, { toValue: 1, friction: 6, tension: 60, useNativeDriver: true }).start();
      Animated.sequence([
        Animated.timing(flash, { toValue: 1, duration: 110, useNativeDriver: true }),
        Animated.timing(flash, { toValue: 0.4, duration: 480, useNativeDriver: true }),
      ]).start();
      return () => l.stop();
    }
    // cast finished: motes fling back out, shockwave rolls off the glass
    Animated.spring(pull, { toValue: 0, friction: 4, tension: 50, useNativeDriver: true }).start();
    Animated.timing(flash, { toValue: 0, duration: 260, useNativeDriver: true }).start();
    if (wasCasting.current) {
      wave.setValue(0);
      Animated.timing(wave, { toValue: 1, duration: 700, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    }
  }, [casting]);

  const ringRot = Animated.add(spin, fast).interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'], extrapolate: 'extend' });
  const mistRot = Animated.add(spin, fast).interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-720deg'], extrapolate: 'extend' });
  const auraScale = Animated.add(breathe.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1.06] }), pull.interpolate({ inputRange: [0, 1], outputRange: [0, 0.12] }));
  const auraOpacity = breathe.interpolate({ inputRange: [0, 1], outputRange: [0.55, 0.95] });
  const lift = bob.interpolate({ inputRange: [0, 1], outputRange: [mini ? 1 : 3, mini ? -1 : -3] });
  const ringScale = pull.interpolate({ inputRange: [0, 1], outputRange: [1, 1.07] });
  const moteScale = pull.interpolate({ inputRange: [0, 1], outputRange: [1, 0.52] });
  const moteOpacity = pull.interpolate({ inputRange: [0, 1], outputRange: [0.75, 1] });
  const waveScale = wave.interpolate({ inputRange: [0, 1], outputRange: [0.62, 1.55] });
  const waveOpacity = wave.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.9, 0] });

  const S = size;
  const sphere = S * 0.62;
  const [core, mid, edge] = t.orb;

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={() => Animated.spring(press, { toValue: 0.92, useNativeDriver: true, speed: 40 }).start()}
      onPressOut={() => Animated.spring(press, { toValue: 1, useNativeDriver: true, friction: 4 }).start()}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel="Scan card"
    >
      <Animated.View style={{ width: S, height: S, alignItems: 'center', justifyContent: 'center', transform: [{ translateY: lift }, { scale: press }] }}>
        {/* aura */}
        <Animated.View style={{ position: 'absolute', opacity: auraOpacity, transform: [{ scale: auraScale }] }}>
          <Svg width={S} height={S}>
            <Defs>
              <RadialGradient id={gid + 'a'} cx="50%" cy="50%" r="50%">
                <Stop offset="0.45" stopColor={t.accent} stopOpacity={0.45} />
                <Stop offset="1" stopColor={t.accent} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Circle cx={S / 2} cy={S / 2} r={S / 2} fill={`url(#${gid}a)`} />
          </Svg>
        </Animated.View>

        {/* shockwave */}
        {!mini && (
          <Animated.View pointerEvents="none" style={{ position: 'absolute', width: sphere, height: sphere, borderRadius: sphere, borderWidth: 2, borderColor: core, opacity: waveOpacity, transform: [{ scale: waveScale }] }} />
        )}

        {/* rune ring */}
        <Animated.View style={{ position: 'absolute', transform: [{ rotate: ringRot }, { scale: ringScale }] }}>
          <Svg width={S * 0.92} height={S * 0.92} viewBox="0 0 100 100">
            <Circle cx={50} cy={50} r={44} stroke={t.accent} strokeOpacity={0.55} strokeWidth={0.7} fill="none" />
            <Circle cx={50} cy={50} r={38.5} stroke={t.accent} strokeOpacity={0.3} strokeWidth={0.5} strokeDasharray="1.5 3" fill="none" />
            {!mini &&
              Array.from({ length: 24 }, (_, i) => {
                // scanner ticks: long every 90°, short between
                const a = (i / 24) * Math.PI * 2;
                const long = i % 6 === 0;
                const r0 = long ? 38.5 : 40.5;
                return (
                  <Path
                    key={i}
                    d={`M${50 + Math.cos(a) * r0} ${50 + Math.sin(a) * r0} L${50 + Math.cos(a) * 44} ${50 + Math.sin(a) * 44}`}
                    stroke={t.accent}
                    strokeOpacity={long ? 0.95 : 0.5}
                    strokeWidth={long ? 1.8 : 0.9}
                  />
                );
              })}
          </Svg>
        </Animated.View>

        {/* orbiting motes */}
        {motes.map((m, i) => (
          <Animated.View
            key={i}
            pointerEvents="none"
            style={{
              position: 'absolute',
              width: S,
              height: S,
              opacity: moteOpacity,
              transform: [{ rotate: m.v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${360 * m.dir}deg`], extrapolate: 'extend' }) }, { scale: moteScale }],
            }}
          >
            <View style={{ position: 'absolute', left: S / 2 - m.size / 2, top: S / 2 - S * m.r - m.size / 2, width: m.size, height: m.size, borderRadius: m.size, backgroundColor: i % 2 ? core : t.accent, shadowColor: t.accent, shadowOpacity: 1, shadowRadius: 4 }} />
          </Animated.View>
        ))}

        {/* glass sphere */}
        <View style={{ width: sphere, height: sphere, borderRadius: sphere / 2, overflow: 'hidden' }}>
          <Svg width={sphere} height={sphere}>
            <Defs>
              <RadialGradient id={gid + 'g'} cx="38%" cy="32%" r="72%">
                <Stop offset="0" stopColor={core} />
                <Stop offset="0.38" stopColor={mid} />
                <Stop offset="1" stopColor={edge} />
              </RadialGradient>
            </Defs>
            <Circle cx={sphere / 2} cy={sphere / 2} r={sphere / 2} fill={`url(#${gid}g)`} />
          </Svg>
          <Animated.View style={{ position: 'absolute', width: sphere, height: sphere, transform: [{ rotate: mistRot }] }}>
            <Svg width={sphere} height={sphere} viewBox="0 0 100 100">
              <Path d="M22 58 C30 30 62 26 76 46" stroke={core} strokeOpacity={0.35} strokeWidth={5} fill="none" strokeLinecap="round" />
              <Path d="M30 74 C46 80 70 70 78 56" stroke={core} strokeOpacity={0.18} strokeWidth={7} fill="none" strokeLinecap="round" />
              <Circle cx={64} cy={38} r={2.2} fill={core} fillOpacity={0.6} />
              <Circle cx={36} cy={66} r={1.6} fill={core} fillOpacity={0.5} />
            </Svg>
          </Animated.View>
          <View style={{ position: 'absolute', left: sphere * 0.2, top: sphere * 0.14, width: sphere * 0.26, height: sphere * 0.14, borderRadius: sphere, backgroundColor: '#fff', opacity: 0.32, transform: [{ rotate: '-28deg' }] }} />
          <Animated.View style={{ position: 'absolute', width: sphere, height: sphere, backgroundColor: core, opacity: flash }} />
        </View>
        <View pointerEvents="none" style={{ position: 'absolute', width: sphere + 3, height: sphere + 3, borderRadius: sphere, borderWidth: 1.5, borderColor: t.accent, opacity: 0.7 }} />
      </Animated.View>
    </Pressable>
  );
}
