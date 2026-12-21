import React, { useEffect, useRef, useState } from 'react';
import { Animated, Dimensions, Easing, StyleSheet, View } from 'react-native';
import Svg, { Polyline } from 'react-native-svg';
import { alpha, Theme } from '../theme';

/**
 * Living backgrounds for the louder themes. Everything here is opacity and transform
 * on the native driver, sits behind the UI and ignores touches, so it costs very little.
 */
export function BackdropFx({ t }: { t: Theme }) {
  if (!t.fx) return null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {t.fx === 'trippy' && <Trippy t={t} />}
      {t.fx === 'storm' && <Storm t={t} />}
      {t.fx === 'missiles' && <Missiles t={t} />}
      {t.fx === 'oil' && <Oil t={t} />}
      {t.fx === 'void' && <Void t={t} />}
    </View>
  );
}

const loop = (v: Animated.Value, ms: number, easing = Easing.inOut(Easing.sin)) =>
  Animated.loop(
    Animated.sequence([
      Animated.timing(v, { toValue: 1, duration: ms, easing, useNativeDriver: true }),
      Animated.timing(v, { toValue: 0, duration: ms, easing, useNativeDriver: true }),
    ])
  );

function useLoop(ms: number, delay = 0) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const a = loop(v, ms);
    const id = setTimeout(() => a.start(), delay);
    return () => {
      clearTimeout(id);
      a.stop();
    };
  }, []);
  return v;
}

/** soft glowing disc made of stacked translucent circles */
function Glow({ size, color, style }: { size: number; color: string; style?: any }) {
  return (
    <Animated.View style={[{ position: 'absolute', width: size, height: size }, style]}>
      {[1, 0.72, 0.46].map((k, i) => (
        <View
          key={i}
          style={{
            position: 'absolute',
            left: (size * (1 - k)) / 2,
            top: (size * (1 - k)) / 2,
            width: size * k,
            height: size * k,
            borderRadius: (size * k) / 2,
            backgroundColor: alpha(color, 0.07 + i * 0.05),
          }}
        />
      ))}
    </Animated.View>
  );
}

/** Fever Dream: three colour clouds breathing and orbiting into each other. */
function Trippy({ t }: { t: Theme }) {
  const { width: W, height: H } = Dimensions.get('window');
  const a = useLoop(5200);
  const b = useLoop(7300, 900);
  const c = useLoop(6100, 400);
  const S = W * 1.15;
  return (
    <>
      <Glow
        size={S}
        color={t.accent}
        style={{ left: -S * 0.35, top: H * 0.05, opacity: a.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }), transform: [{ translateX: a.interpolate({ inputRange: [0, 1], outputRange: [0, W * 0.35] }) }, { scale: a.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1.15] }) }] }}
      />
      <Glow
        size={S}
        color={t.accent2}
        style={{ left: W * 0.3, top: H * 0.38, opacity: b.interpolate({ inputRange: [0, 1], outputRange: [1, 0.45] }), transform: [{ translateY: b.interpolate({ inputRange: [0, 1], outputRange: [0, -H * 0.22] }) }, { scale: b.interpolate({ inputRange: [0, 1], outputRange: [1.1, 0.8] }) }] }}
      />
      <Glow
        size={S * 0.8}
        color={t.value}
        style={{ left: W * 0.05, top: H * 0.62, opacity: c.interpolate({ inputRange: [0, 1], outputRange: [0.25, 0.7] }), transform: [{ translateX: c.interpolate({ inputRange: [0, 1], outputRange: [W * 0.3, -W * 0.1] }) }] }}
      />
    </>
  );
}

/** Stormcall: the sky lights up now and then, with a forked bolt somewhere on screen. */
function Storm({ t }: { t: Theme }) {
  const { width: W, height: H } = Dimensions.get('window');
  const flash = useRef(new Animated.Value(0)).current;
  const [bolt, setBolt] = useState<string>('');
  useEffect(() => {
    let id: ReturnType<typeof setTimeout>;
    const strike = () => {
      // a jagged path from the top edge down a third of the screen
      let x = W * (0.15 + Math.random() * 0.7);
      let y = 0;
      const pts = [`${x},${y}`];
      while (y < H * 0.42) {
        y += 18 + Math.random() * 34;
        x += (Math.random() - 0.5) * 46;
        pts.push(`${x.toFixed(0)},${y.toFixed(0)}`);
      }
      setBolt(pts.join(' '));
      Animated.sequence([
        Animated.timing(flash, { toValue: 1, duration: 60, useNativeDriver: true }),
        Animated.timing(flash, { toValue: 0.2, duration: 90, useNativeDriver: true }),
        Animated.timing(flash, { toValue: 0.85, duration: 50, useNativeDriver: true }),
        Animated.timing(flash, { toValue: 0, duration: 520, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      ]).start();
      id = setTimeout(strike, 5000 + Math.random() * 7000);
    };
    id = setTimeout(strike, 2200);
    return () => clearTimeout(id);
  }, []);
  return (
    <>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: alpha(t.accent2, 0.13), opacity: flash }]} />
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: flash }]}>
        {bolt ? (
        <Svg width={W} height={H}>
          <Polyline points={bolt} fill="none" stroke={alpha(t.accent, 0.35)} strokeWidth={9} strokeLinejoin="round" />
          <Polyline points={bolt} fill="none" stroke="#FFFFFF" strokeWidth={2.2} strokeLinejoin="round" />
        </Svg>
        ) : null}
      </Animated.View>
    </>
  );
}

/** Magic Missile: glowing darts streak across in a little volley, then a pause. */
function Missiles({ t }: { t: Theme }) {
  const { width: W, height: H } = Dimensions.get('window');
  const darts = useRef([0, 1, 2].map(() => new Animated.Value(0))).current;
  const [lane, setLane] = useState(0.3);
  useEffect(() => {
    let id: ReturnType<typeof setTimeout>;
    const volley = () => {
      setLane(0.12 + Math.random() * 0.6);
      Animated.stagger(
        170,
        darts.map((d) => {
          d.setValue(0);
          return Animated.timing(d, { toValue: 1, duration: 1100, easing: Easing.in(Easing.quad), useNativeDriver: true });
        })
      ).start();
      id = setTimeout(volley, 4200 + Math.random() * 4000);
    };
    id = setTimeout(volley, 1500);
    return () => clearTimeout(id);
  }, []);
  return (
    <>
      {darts.map((d, i) => (
        <Animated.View
          key={i}
          style={{
            position: 'absolute',
            left: 0,
            top: H * lane + i * 26,
            width: 70,
            height: 4,
            borderRadius: 2,
            backgroundColor: i === 1 ? t.accent2 : t.accent,
            shadowColor: t.accent,
            shadowOpacity: 1,
            shadowRadius: 8,
            opacity: d.interpolate({ inputRange: [0, 0.1, 0.85, 1], outputRange: [0, 0.9, 0.9, 0] }),
            transform: [
              { translateX: d.interpolate({ inputRange: [0, 1], outputRange: [-90, W + 20] }) },
              { translateY: d.interpolate({ inputRange: [0, 1], outputRange: [0, -H * 0.12] }) },
              { rotate: '-7deg' },
            ],
          }}
        />
      ))}
    </>
  );
}

/** Glistening Oil: a slow sheen rolls down the screen like something wet and alive. */
function Oil({ t }: { t: Theme }) {
  const { width: W, height: H } = Dimensions.get('window');
  const v = useLoop(6800);
  return (
    <Animated.View
      style={{
        position: 'absolute',
        left: -W * 0.2,
        width: W * 1.4,
        height: H * 0.35,
        borderRadius: W,
        backgroundColor: alpha(t.accent, 0.05),
        transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [-H * 0.2, H * 0.85] }) }, { scaleX: 1.2 }],
      }}
    />
  );
}

/** Eldritch Void: a pale ring that slowly opens, like something looking back. */
function Void({ t }: { t: Theme }) {
  const { width: W, height: H } = Dimensions.get('window');
  const v = useLoop(5600);
  const R = W * 0.9;
  return (
    <Animated.View
      style={{
        position: 'absolute',
        left: (W - R) / 2,
        top: H * 0.33 - R / 2,
        width: R,
        height: R,
        borderRadius: R / 2,
        borderWidth: 1.5,
        borderColor: alpha(t.accent2, 0.35),
        opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.15, 0.6] }),
        transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1.1] }) }],
      }}
    />
  );
}
