import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { DropTier, ScannedCard } from '../types';
import { TIER_META } from '../services/scanner';
import { F, money, useTheme } from '../theme';
import { Flourish, Sparkle } from './Runes';

/** The drop splash: title stamps in, a flavour line underneath, then it lifts away. */
export default function DropBanner({ tier, card, onDone }: { tier: DropTier; card: ScannedCard; onDone: () => void }) {
  const t = useTheme();
  const meta = TIER_META[tier];
  const quip = useMemo(() => meta.quips[Math.floor(Math.random() * meta.quips.length)], [card.uid]);
  const a = useRef(new Animated.Value(0)).current;
  const shake = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.sequence([
      Animated.spring(a, { toValue: 1, friction: 5, tension: 140, useNativeDriver: true }),
      Animated.delay(tier === 'jackpot' ? 2300 : 1600),
      Animated.timing(a, { toValue: 2, duration: 380, easing: Easing.in(Easing.quad), useNativeDriver: true }),
    ]).start(() => onDone());
    if (tier === 'legendary' || tier === 'jackpot') {
      Animated.sequence(
        [6, -6, 4, -4, 2, 0].map((v) => Animated.timing(shake, { toValue: v, duration: 45, useNativeDriver: true }))
      ).start();
    }
  }, []);

  const scale = a.interpolate({ inputRange: [0, 1, 2], outputRange: [2.4, 1, 0.92] });
  const opacity = a.interpolate({ inputRange: [0, 0.35, 1, 2], outputRange: [0, 1, 1, 0] });
  const translateY = a.interpolate({ inputRange: [0, 1, 2], outputRange: [0, 0, -50] });

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, s.center]}>
      <Animated.View style={{ alignItems: 'center', opacity, transform: [{ translateX: shake }, { scale }, { translateY }] }}>
        <Flourish width={220} color={meta.color} />
        <Text style={[s.label, { color: meta.color, textShadowColor: meta.color, fontFamily: F.cinzelBlack }]}>{meta.label.toUpperCase()}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={[s.price, { fontFamily: F.bodyBlack, color: t.ink }]}>{money(card.priceUsd)}</Text>
          {card.foil ? <Sparkle size={18} color={meta.color} /> : null}
        </View>
        <Text style={[s.name, { fontFamily: F.bodyBold, color: t.ink }]} numberOfLines={1}>
          {card.name}
          {card.foil ? ' · foil' : ''}
        </Text>
        <Text style={[s.quip, { fontFamily: F.fellItalic, color: t.faded }]}>{quip}</Text>
        <Flourish width={140} color={meta.color} />
        <Text style={[s.xp, { color: meta.color, fontFamily: F.cinzel }]}>+{meta.xp} XP</Text>
      </Animated.View>
    </View>
  );
}

const s = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center', paddingBottom: 140, backgroundColor: '#000000B3' },
  label: { fontSize: 34, letterSpacing: 2, textShadowRadius: 22, textShadowOffset: { width: 0, height: 0 }, textAlign: 'center', marginVertical: 6 },
  price: { fontSize: 40, textShadowColor: '#000', textShadowRadius: 10 },
  name: { fontSize: 16, marginTop: 2, maxWidth: 300, textShadowColor: '#000', textShadowRadius: 8 },
  quip: { fontSize: 16, marginTop: 6, marginBottom: 8, textShadowColor: '#000', textShadowRadius: 6 },
  xp: { fontSize: 12, letterSpacing: 2, marginTop: 6 },
});
