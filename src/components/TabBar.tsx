import React, { useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../store';
import { alpha, F, useTheme } from '../theme';
import { CrystalIcon, EyeIcon, FanIcon, HatIcon, TomeIcon } from './MagicIcons';
import { TAB_HELP } from './Tour';
import { play } from '../services/sfx';

export type Tab = 'collections' | 'decks' | 'scan' | 'ask' | 'profile';

// Plain names on the bar so nobody has to guess; the wizard names live in the screen titles.
const TABS: { key: Tab; Icon: typeof TomeIcon; label: string }[] = [
  { key: 'collections', Icon: TomeIcon, label: 'Collection' },
  { key: 'decks', Icon: FanIcon, label: 'Decks' },
  { key: 'scan', Icon: CrystalIcon, label: 'Scan' },
  { key: 'ask', Icon: EyeIcon, label: 'Ask AI' },
  { key: 'profile', Icon: HatIcon, label: 'Profile' },
];

export default function TabBar({ tab, onChange: change }: { tab: Tab; onChange: (t: Tab) => void }) {
  const onChange = (k: Tab) => {
    if (k !== tab) play('tap', { ui: true });
    change(k);
  };
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const risers = useStore((s) => s.alerts.some((a) => !a.seen));
  const [tip, setTip] = useState<number | null>(null);
  const tipA = useRef(new Animated.Value(0)).current;

  const showTip = (i: number) => {
    setTip(i);
    tipA.setValue(0);
    Animated.sequence([
      Animated.timing(tipA, { toValue: 1, duration: 160, useNativeDriver: true }),
      Animated.delay(2200),
      Animated.timing(tipA, { toValue: 0, duration: 220, useNativeDriver: true }),
    ]).start(() => setTip(null));
  };

  return (
    <View style={{ backgroundColor: t.panel }}>
      {tip != null && (
        <Animated.View pointerEvents="none" style={[s.tip, { backgroundColor: t.panel, borderColor: t.accent, opacity: tipA, transform: [{ translateY: tipA.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }] }]}>
          <Text style={{ fontFamily: F.bodyBold, color: t.ink, fontSize: 14 }}>
            {TAB_HELP[tip].name} <Text style={{ fontFamily: F.fellItalic, color: t.faded }}>· {TAB_HELP[tip].lore}</Text>
          </Text>
          <Text style={{ fontFamily: F.body, color: t.faded, fontSize: 13, marginTop: 2 }}>{TAB_HELP[tip].text}</Text>
        </Animated.View>
      )}
      <View style={{ height: 1, backgroundColor: t.line }} />
      <View style={{ height: 1, backgroundColor: alpha(t.accent, 0.18), marginTop: 2 }} />
      <View style={[s.bar, { paddingBottom: Math.max(insets.bottom, 8) }]}>
        {TABS.map((x, i) => {
          const on = tab === x.key;
          if (x.key === 'scan') {
            // the only real orb lives on the Scan screen; here it's just a tab
            return (
              <Pressable key={x.key} onPress={() => onChange('scan')} onLongPress={() => showTip(i)} style={s.orbSlot} accessibilityLabel="Scan">
                <View style={[s.orbWell, { backgroundColor: on ? alpha(t.accent, 0.14) : t.panel, borderColor: on ? t.accent : t.line }]}>
                  <x.Icon size={30} color={on ? t.accent : t.faded} glow={on ? t.accent : undefined} on={on} />
                </View>
                <Text style={[s.label, { color: on ? t.accent : t.dim, fontFamily: F.cinzel }]}>{x.label}</Text>
              </Pressable>
            );
          }
          return (
            <Pressable key={x.key} onPress={() => onChange(x.key)} onLongPress={() => showTip(i)} style={s.item} hitSlop={6} accessibilityLabel={x.label}>
              <View>
                <x.Icon size={27} color={on ? t.accent : t.dim} glow={on ? t.accent : undefined} on={on} />
                {x.key === 'collections' && risers ? <View style={[s.badge, { backgroundColor: t.good, borderColor: t.panel }]} /> : null}
              </View>
              <Text style={[s.label, { color: on ? t.ink : t.dim, fontFamily: F.cinzel }]}>{x.label}</Text>
              <View style={[s.tick, { backgroundColor: on ? t.accent : 'transparent' }]} />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', paddingTop: 6, alignItems: 'flex-end' },
  item: { flex: 1, alignItems: 'center', gap: 3 },
  label: { fontSize: 9.5, letterSpacing: 1.1 },
  badge: { position: 'absolute', top: -1, right: -3, width: 9, height: 9, borderRadius: 5, borderWidth: 1.5 },
  tick: { width: 14, height: 2, marginTop: 1 },
  orbSlot: { flex: 1, alignItems: 'center', marginTop: -18 },
  orbWell: { width: 54, height: 54, borderRadius: 27, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  tip: { position: 'absolute', bottom: '100%', left: 14, right: 14, marginBottom: 8, borderWidth: 1, borderRadius: 6, padding: 10, zIndex: 10 },
});
