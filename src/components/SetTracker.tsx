import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, View } from 'react-native';
import { useStore } from '../store';
import { ScannedCard } from '../types';
import { setCards, setInfo } from '../services/scryfall';
import { money, useTheme } from '../theme';
import CardArt from './CardArt';
import { Empty, Panel, Sheet, Txt } from './ui';

/** How much of each set you own (unique collector numbers across every collection). */
export default function SetTracker() {
  const t = useTheme();
  const collections = useStore((s) => s.collections);
  const sets = useStore((s) => s.sets);
  const cacheSets = useStore((s) => s.cacheSets);
  const [open, setOpen] = useState<string | null>(null);

  const owned = useMemo(() => {
    const m: Record<string, { name: string; nums: Set<string>; value: number }> = {};
    collections.forEach((col) =>
      col.cards.forEach((c) => {
        const e = (m[c.setCode] ??= { name: c.setName, nums: new Set(), value: 0 });
        e.nums.add(c.collectorNumber);
        e.value += c.priceUsd ?? 0;
      })
    );
    return m;
  }, [collections]);

  // fetch set sizes we haven't cached yet (quietly, a few at a time)
  useEffect(() => {
    const need = Object.keys(owned).filter((code) => !sets[code]).slice(0, 12);
    if (!need.length) return;
    let dead = false;
    (async () => {
      const got = [];
      for (const code of need) {
        try {
          got.push(await setInfo(code));
        } catch {}
        if (dead) return;
      }
      if (got.length) cacheSets(got);
    })();
    return () => {
      dead = true;
    };
  }, [Object.keys(owned).join()]);

  const rows = Object.entries(owned)
    .map(([code, o]) => {
      const size = sets[code]?.count;
      const have = o.nums.size;
      return { code, name: sets[code]?.name ?? o.name, have, size, pct: size ? Math.min(1, have / size) : null, value: o.value };
    })
    .sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1) || b.have - a.have);

  return (
    <>
      <FlatList
        data={rows}
        keyExtractor={(r) => r.code}
        contentContainerStyle={{ padding: 14, paddingTop: 4, gap: 8 }}
        ListEmptyComponent={<Empty rune="ingwaz" title="No sets started" text="File some cards and every set you touch shows up here with how close you are." />}
        renderItem={({ item }) => (
          <Panel onPress={() => setOpen(item.code)}>
            <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
              <Txt v="label" color={t.accent} style={{ width: 46 }}>
                {item.code}
              </Txt>
              <Txt v="bodyBold" numberOfLines={1} style={{ flex: 1 }}>
                {item.name}
              </Txt>
              <Txt v="num" style={{ fontSize: 16 }} color={item.pct != null && item.pct >= 1 ? t.good : t.ink}>
                {item.pct != null ? `${Math.floor(item.pct * 100)}%` : `${item.have}`}
              </Txt>
            </View>
            <View style={{ height: 4, backgroundColor: t.line, marginTop: 8 }}>
              <View style={{ height: 4, width: `${(item.pct ?? 0) * 100}%`, backgroundColor: item.pct != null && item.pct >= 1 ? t.good : t.accent }} />
            </View>
            <Txt v="small" style={{ marginTop: 5 }}>
              {item.size ? `${item.have} of ${item.size} cards` : `${item.have} owned · set size loads when online`} · {money(item.value)} held
            </Txt>
          </Panel>
        )}
      />
      <MissingSheet code={open} have={open ? owned[open]?.nums : undefined} onClose={() => setOpen(null)} />
    </>
  );
}

function MissingSheet({ code, have, onClose }: { code: string | null; have?: Set<string>; onClose: () => void }) {
  const t = useTheme();
  const sets = useStore((s) => s.sets);
  const [list, setList] = useState<ScannedCard[] | null>(null);
  const [err, setErr] = useState(false);

  useEffect(() => {
    if (!code) return;
    setList(null);
    setErr(false);
    setCards(code)
      .then((all) => setList(all.filter((c) => !have?.has(c.collectorNumber)).sort((a, b) => (b.priceNonfoil ?? 0) - (a.priceNonfoil ?? 0))))
      .catch(() => setErr(true));
  }, [code]);

  const cost = (list ?? []).reduce((s, c) => s + (c.priceNonfoil ?? 0), 0);

  return (
    <Sheet visible={!!code} onClose={onClose} title={code ? sets[code]?.name ?? code : ''}>
      {err ? (
        <Txt v="flavor">Couldn't fetch the set list. Needs a connection.</Txt>
      ) : !list ? (
        <ActivityIndicator color={t.accent} style={{ margin: 20 }} />
      ) : (
        <>
          <Txt v="flavor" style={{ marginTop: -8, marginBottom: 10 }}>
            {list.length ? `Missing ${list.length}. Buying the lot as singles runs about ${money(cost)}.` : 'Every booster card accounted for. Well done.'}
          </Txt>
          <FlatList
            data={list}
            keyExtractor={(c) => c.id}
            style={{ maxHeight: 440 }}
            initialNumToRender={14}
            renderItem={({ item }) => (
              <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6, borderBottomWidth: 1, borderColor: t.line }}>
                <CardArt card={item} width={28} zoomable />
                <Txt v="small" style={{ width: 44, marginLeft: 10 }}>
                  #{item.collectorNumber}
                </Txt>
                <Txt v="bodyBold" numberOfLines={1} style={{ flex: 1 }}>
                  {item.name}
                </Txt>
                <Txt v="bodyBold" color={t.value}>
                  {money(item.priceNonfoil)}
                </Txt>
              </View>
            )}
          />
        </>
      )}
    </Sheet>
  );
}
