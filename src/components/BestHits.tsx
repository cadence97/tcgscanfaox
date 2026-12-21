import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useStore } from '../store';
import { ScannedCard } from '../types';
import { alpha, money, useTheme } from '../theme';
import CardArt from './CardArt';
import { Panel, Txt } from './ui';

/**
 * Your best hits: the most valuable cards across every collection (and the pile you're
 * scanning). Tick "single" on a card you bought on its own rather than pulled from bulk:
 * it drops out of the hits, so the list only shows what the bulk actually gave you.
 */
export default function BestHits() {
  const t = useTheme();
  const collections = useStore((s) => s.collections);
  const session = useStore((s) => s.session);
  const setSingle = useStore((s) => s.setSingle);
  const [showSingles, setShowSingles] = useState(false);

  const { hits, singles } = useMemo(() => {
    const seen = new Set<string>();
    const all: ScannedCard[] = [];
    for (const c of [...collections.flatMap((x) => x.cards), ...session]) {
      if (seen.has(c.uid)) continue;
      seen.add(c.uid);
      all.push(c);
    }
    const byValue = (a: ScannedCard, b: ScannedCard) => (b.priceUsd ?? 0) - (a.priceUsd ?? 0);
    return {
      hits: all.filter((c) => !c.single && (c.priceUsd ?? 0) > 0).sort(byValue).slice(0, 5),
      singles: all.filter((c) => c.single).sort(byValue),
    };
  }, [collections, session]);

  if (!hits.length && !singles.length) return null;
  const list = showSingles ? singles : hits;
  return (
    <Panel>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Txt v="label" style={{ flex: 1 }}>
          {showSingles ? 'BOUGHT AS SINGLES' : 'BEST HITS'}
        </Txt>
        {singles.length ? (
          <Pressable onPress={() => setShowSingles(!showSingles)} hitSlop={8}>
            <Txt v="label" color={t.accent}>
              {showSingles ? '‹ BEST HITS' : `SINGLES · ${singles.length} ›`}
            </Txt>
          </Pressable>
        ) : null}
      </View>
      <Txt v="small" style={{ marginTop: 2, marginBottom: 6 }}>
        {showSingles ? 'Untick a card to count it as a hit again.' : 'Your most valuable pulls. Tick a card you bought as a single and it leaves this list.'}
      </Txt>
      {list.map((c, i) => (
        <View key={c.uid} style={[s.row, { borderColor: t.line }, i === 0 && { borderTopWidth: 0 }]}>
          <Txt v="num" color={i === 0 && !showSingles ? t.value : t.dim} style={{ width: 22, fontSize: 15 }}>
            {i + 1}
          </Txt>
          <CardArt card={c} width={40} zoomable glow={i === 0 && !showSingles ? t.value : undefined} />
          <View style={{ flex: 1, marginLeft: 10 }}>
            <Txt v="bodyBold" numberOfLines={1}>
              {c.printedName ?? c.name}
            </Txt>
            <Txt v="small" numberOfLines={1}>
              {c.setCode} · {c.setName}
              {c.foil ? ' · Foil' : ''}
            </Txt>
          </View>
          <Txt v="bodyBold" color={t.value} style={{ marginRight: 10 }}>
            {money(c.priceUsd)}
          </Txt>
          <Pressable onPress={() => setSingle(c.uid, !c.single)} hitSlop={8} style={{ alignItems: 'center' }} accessibilityRole="checkbox" accessibilityState={{ checked: !!c.single }} accessibilityLabel="Bought as a single">
            <View style={[s.box, { borderColor: c.single ? t.accent : t.faded, backgroundColor: c.single ? alpha(t.accent, 0.25) : 'transparent' }]}>
              {c.single ? (
                <Txt v="bodyBold" color={t.accent} style={{ fontSize: 13, lineHeight: 16 }}>
                  ✓
                </Txt>
              ) : null}
            </View>
            <Txt v="label" style={{ fontSize: 7, marginTop: 2 }}>
              SINGLE
            </Txt>
          </Pressable>
        </View>
      ))}
      {!list.length ? <Txt v="flavor">Nothing here yet.</Txt> : null}
    </Panel>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 7, borderTopWidth: StyleSheet.hairlineWidth },
  box: { width: 22, height: 22, borderRadius: 4, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
});
