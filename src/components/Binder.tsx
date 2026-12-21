import React, { useState } from 'react';
import { Dimensions, FlatList, Pressable, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { ScannedCard } from '../types';
import { alpha, money, useTheme } from '../theme';
import CardArt from './CardArt';
import { Sparkle } from './Runes';
import { Txt } from './ui';
import { openViewer } from './viewerStore';

const { width: SW } = Dimensions.get('window');
const PAGE_PAD = 16;
const GAP = 8;
// inner width of a page: screen - outer padding - page padding (12+12) - border (2) - spine gap (6)
const MAX_POCKET_W = (SW - PAGE_PAD * 2 - 24 - 2 - 6 - GAP * 2) / 3;

/** A 9-pocket binder you page through sideways. Tap a pocket for the full picture, long-press for options. */
export default function Binder({ cards, onPick }: { cards: ScannedCard[]; onPick: (c: ScannedCard) => void }) {
  const t = useTheme();
  const [page, setPage] = useState(0);
  const [h, setH] = useState(0);
  // fit three rows in whatever height we get: rows of card + price label, gaps, page padding, footer
  const POCKET_W = h ? Math.min(MAX_POCKET_W, ((h - 70 - 24 - GAP * 2 - 3 * 16) / 3 - 8) / 1.395 + 8) : MAX_POCKET_W;
  const pages: (ScannedCard | null)[][] = [];
  for (let i = 0; i < Math.max(cards.length, 1); i += 9) {
    const p: (ScannedCard | null)[] = cards.slice(i, i + 9);
    while (p.length < 9) p.push(null);
    pages.push(p);
  }

  return (
    <View style={{ flex: 1 }} onLayout={(e) => setH(e.nativeEvent.layout.height)}>
      <FlatList
        horizontal
        pagingEnabled
        data={pages}
        keyExtractor={(_, i) => String(i)}
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / SW))}
        onScroll={(e) => {
          const p = Math.round(e.nativeEvent.contentOffset.x / SW);
          if (p !== page) setPage(p);
        }}
        scrollEventThrottle={64}
        renderItem={({ item, index }) => (
          <View style={{ width: SW, paddingHorizontal: PAGE_PAD }}>
            {/* the page: leather edge, ring holes on the spine side */}
            <LinearGradient colors={[t.panelHi, t.panel]} style={{ borderRadius: 6, borderWidth: 1, borderColor: t.line, padding: 12, paddingLeft: 12 }}>
              <View style={{ position: 'absolute', left: 4, top: 30, bottom: 30, justifyContent: 'space-between' }}>
                {[0, 1, 2].map((r) => (
                  <View key={r} style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: t.bg, borderWidth: 1, borderColor: t.line }} />
                ))}
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: GAP, marginLeft: 6, justifyContent: 'center' }}>
                {item.map((c, i) =>
                  c ? (
                    <Pressable key={c.uid} onPress={() => openViewer(c)} onLongPress={() => onPick(c)} style={{ width: POCKET_W }}>
                      <View style={{ borderRadius: 4, padding: 3, backgroundColor: alpha('#ffffff', 0.04), borderWidth: 1, borderColor: alpha('#ffffff', 0.09) }}>
                        <CardArt card={c} width={POCKET_W - 8} />
                        {/* pocket sheen */}
                        <LinearGradient pointerEvents="none" colors={['#ffffff14', 'transparent', '#ffffff08']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: 4 }} />
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3, marginTop: 2 }}>
                        <Txt v="small" color={t.value} style={{ fontSize: 10 }}>
                          {money(c.priceUsd)}
                        </Txt>
                        {c.foil ? <Sparkle size={7} color={t.accent} /> : null}
                      </View>
                    </Pressable>
                  ) : (
                    <View key={`e${index}-${i}`} style={{ width: POCKET_W }}>
                      <View style={{ width: POCKET_W, height: (POCKET_W - 8) * 1.395 + 8, borderRadius: 4, borderWidth: 1, borderStyle: 'dashed', borderColor: t.line }} />
                      <Txt v="small" style={{ fontSize: 10, textAlign: 'center', marginTop: 2 }}>
                        {' '}
                      </Txt>
                    </View>
                  )
                )}
              </View>
            </LinearGradient>
          </View>
        )}
      />
      <View style={{ alignItems: 'center', paddingVertical: 10, gap: 6 }}>
        <Txt v="label">
          PAGE {page + 1} OF {pages.length}
        </Txt>
        {pages.length > 1 && pages.length <= 20 ? (
          <View style={{ flexDirection: 'row', gap: 5 }}>
            {pages.map((_, i) => (
              <View key={i} style={{ width: 6, height: 6, transform: [{ rotate: '45deg' }], backgroundColor: i === page ? t.accent : t.line }} />
            ))}
          </View>
        ) : null}
      </View>
    </View>
  );
}
