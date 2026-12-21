import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useStore } from '../store';
import { alpha, useTheme } from '../theme';
import { Btn, Txt } from './ui';
import { Flourish } from './Runes';
import { CrystalIcon, EyeIcon, FanIcon, HatIcon, TomeIcon } from './MagicIcons';
import Orb from './Orb';

const ICONS: Record<string, typeof TomeIcon> = { tome: TomeIcon, fan: FanIcon, orb: CrystalIcon, eye: EyeIcon, hat: HatIcon };
export const TAB_HELP = [
  { rune: 'tome', name: 'Collection', lore: 'Your stock', text: 'Your piles of cards, sets you are completing, and cards going up in price.' },
  { rune: 'fan', name: 'Decks', lore: 'Builder', text: 'Build decks out of cards you actually own.' },
  { rune: 'orb', name: 'Scan', lore: 'All 4 games', text: 'Opens the scanner. Hold a Magic, Pokémon, One Piece or Riftbound card in the frame; it reads itself, or tap the scan button.' },
  { rune: 'eye', name: 'Ask AI', lore: 'Assistant', text: 'An AI that knows every card. Ask about rules, prices and combos.' },
  { rune: 'hat', name: 'Profile', lore: 'Settings', text: 'Your level, themes, where prices come from, and settings.' },
];

/** One-time "here's what everything is" sheet. Reopen from Profile. */
export default function Tour() {
  const t = useTheme();
  const seen = useStore((s) => s.settings.seenTour);
  const setSettings = useStore((s) => s.setSettings);
  if (seen) return null;
  const done = () => setSettings({ seenTour: true });

  return (
    <Modal visible transparent animationType="fade" onRequestClose={done}>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: '#000000CC' }]} />
      <View style={s.wrap}>
        <View style={[s.card, { backgroundColor: t.panel, borderColor: t.line }]}>
          <ScrollView contentContainerStyle={{ padding: 20 }}>
            <View style={{ alignItems: 'center' }}>
              <Orb t={t} size={84} mini />
              <Txt v="display" style={{ marginTop: 6, textAlign: 'center' }}>
                Welcome to TCGScanFaox
              </Txt>
              <Txt v="flavor" style={{ textAlign: 'center', marginTop: 2 }}>
                Five tabs along the bottom. Here's what each one does.
              </Txt>
              <View style={{ marginVertical: 12 }}>
                <Flourish width={160} color={t.accent} />
              </View>
            </View>
            {TAB_HELP.map((h) => (
              <View key={h.name} style={[s.row, { borderColor: alpha(t.line, 0.8) }]}>
                <View style={[s.icon, { borderColor: t.line }]}>
                  {React.createElement(ICONS[h.rune], { size: 26, color: t.accent })}
                </View>
                <View style={{ flex: 1 }}>
                  <Txt v="bodyBold">
                    {h.name}{' '}
                    <Txt v="flavor" style={{ fontSize: 13 }}>
                      · {h.lore}
                    </Txt>
                  </Txt>
                  <Txt v="small" style={{ fontSize: 13, color: t.faded, marginTop: 1 }}>
                    {h.text}
                  </Txt>
                </View>
              </View>
            ))}
            <Txt v="small" style={{ textAlign: 'center', marginVertical: 12 }}>
              Tip: press and hold any tab for a reminder.
            </Txt>
            <Btn title="Let's dig" onPress={done} />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, justifyContent: 'center', padding: 18 },
  card: { borderWidth: 1, borderRadius: 10, maxHeight: '92%', overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderTopWidth: 1 },
  icon: { width: 46, height: 46, borderRadius: 23, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
