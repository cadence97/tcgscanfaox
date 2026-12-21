import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useStore, printKey } from '../store';
import { Deck, DeckFormat, ScannedCard } from '../types';
import { alpha, MANA_COLOR, money, useTheme } from '../theme';
import CardArt from '../components/CardArt';
import { Pip, Sparkle } from '../components/Runes';
import { Btn, Chip, Empty, Input, Panel, ScreenHeader, Sheet, Txt } from '../components/ui';
import { confirmDo } from './CollectionsScreen';
import { shareText, toDeckList } from '../services/exporter';

const FORMATS: DeckFormat[] = ['Commander', 'Standard', 'Modern', 'Pioneer', 'Casual'];
const target = (f: DeckFormat) => (f === 'Commander' ? 100 : 60);
const isBasic = (c: ScannedCard) => /Basic Land/i.test(c.typeLine);
const maxCopies = (f: DeckFormat, c: ScannedCard) => (isBasic(c) ? 99 : f === 'Commander' ? 1 : f === 'Casual' ? 99 : 4);
const deckCount = (d: Deck) => d.entries.reduce((s, e) => s + e.qty, 0);
const deckValue = (d: Deck) => d.entries.reduce((s, e) => s + e.qty * (e.card.priceUsd ?? 0), 0);

export default function DecksScreen() {
  const t = useTheme();
  const decks = useStore((s) => s.decks);
  const createDeck = useStore((s) => s.createDeck);
  const [openId, setOpenId] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [name, setName] = useState('');
  const [fmt, setFmt] = useState<DeckFormat>('Commander');
  const open = decks.find((d) => d.id === openId);
  if (open) return <DeckDetail deck={open} onBack={() => setOpenId(null)} />;

  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title="Deck Forge" flavor="Build from what you actually own." right={<Btn title="New" kind="ghost" onPress={() => setNewOpen(true)} />} />
      <FlatList
        data={decks}
        keyExtractor={(d) => d.id}
        contentContainerStyle={{ padding: 14, paddingTop: 4, gap: 10 }}
        ListEmptyComponent={<Empty rune="tiwaz" title="No decks yet" text="Start one and pull cards straight out of your collection." />}
        renderItem={({ item }) => {
          const n = deckCount(item);
          const tg = target(item.format);
          const colors = Array.from(new Set(item.entries.flatMap((e) => e.card.colors)));
          return (
            <Panel onPress={() => setOpenId(item.id)}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Txt v="title" style={{ flex: 1 }}>
                  {item.name}
                </Txt>
                <View style={{ flexDirection: 'row', gap: 3 }}>
                  {colors.map((c) => (
                    <Pip key={c} color={MANA_COLOR[c]} />
                  ))}
                </View>
              </View>
              <Txt v="small" style={{ marginTop: 3, fontSize: 13 }}>
                {item.format} · {n} of {tg} · <Txt v="bodyBold" color={t.value} style={{ fontSize: 13 }}>{money(deckValue(item))}</Txt>
              </Txt>
              <View style={{ height: 3, backgroundColor: t.line, marginTop: 10 }}>
                <View style={{ height: 3, width: `${Math.min(100, (n / tg) * 100)}%`, backgroundColor: n >= tg ? t.good : t.accent }} />
              </View>
            </Panel>
          );
        }}
      />
      <Sheet visible={newOpen} onClose={() => setNewOpen(false)} title="A new deck">
        <Input placeholder="Deck name" value={name} onChangeText={setName} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 16, flexGrow: 0 }}>
          {FORMATS.map((f) => (
            <Chip key={f} label={f} active={fmt === f} onPress={() => setFmt(f)} />
          ))}
        </ScrollView>
        <Btn
          title="Start building"
          onPress={() => {
            const id = createDeck(name, fmt);
            setName('');
            setNewOpen(false);
            setOpenId(id);
          }}
        />
      </Sheet>
    </View>
  );
}

function DeckDetail({ deck, onBack }: { deck: Deck; onBack: () => void }) {
  const t = useTheme();
  const setQty = useStore((s) => s.setDeckQty);
  const del = useStore((s) => s.deleteDeck);
  const collections = useStore((s) => s.collections);
  const [picker, setPicker] = useState(false);

  const owned = useMemo(() => {
    const m: Record<string, number> = {};
    collections.forEach((col) => col.cards.forEach((c) => (m[printKey(c)] = (m[printKey(c)] ?? 0) + 1)));
    return m;
  }, [collections]);

  const n = deckCount(deck);
  const tg = target(deck.format);
  const curve = Array(8).fill(0);
  const colorCount: Record<string, number> = {};
  let lands = 0;
  deck.entries.forEach((e) => {
    if (/Land/.test(e.card.typeLine)) lands += e.qty;
    else curve[Math.min(7, Math.floor(e.card.cmc))] += e.qty;
    e.card.colors.forEach((c) => (colorCount[c] = (colorCount[c] ?? 0) + e.qty));
  });
  const maxCurve = Math.max(1, ...curve);
  const missing = deck.entries.reduce((s, e) => s + Math.max(0, e.qty - (owned[e.key] ?? 0)), 0);

  const groups = useMemo(() => {
    const g: Record<string, typeof deck.entries> = {};
    const kind = (tl: string) =>
      /Creature/.test(tl) ? 'Creatures' : /Land/.test(tl) ? 'Lands' : /Instant|Sorcery/.test(tl) ? 'Spells' : /Artifact/.test(tl) ? 'Artifacts' : /Enchantment/.test(tl) ? 'Enchantments' : 'Other';
    deck.entries.forEach((e) => (g[kind(e.card.typeLine)] ??= []).push(e));
    return Object.entries(g);
  }, [deck.entries]);

  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader
        back={{ label: 'Decks', onPress: onBack }}
        title={deck.name}
        flavor={`${deck.format} · ${n} of ${tg} · ${money(deckValue(deck))}`}
        right={
          <Pressable hitSlop={10} onPress={() => confirmDo('Melt this deck down?', () => { del(deck.id); onBack(); })}>
            <Txt v="label" color={t.bad}>
              DELETE
            </Txt>
          </Pressable>
        }
      />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 30 }}>
        <Panel wrap={{ marginBottom: 12 }}>
          <Txt v="label" style={{ marginBottom: 6 }}>
            MANA CURVE
          </Txt>
          <View style={s.curve}>
            {curve.map((v, i) => (
              <View key={i} style={{ flex: 1, alignItems: 'center' }}>
                <Txt v="small" style={{ fontSize: 10 }}>
                  {v || ' '}
                </Txt>
                <View style={{ width: '56%', height: 3 + (v / maxCurve) * 66, backgroundColor: alpha(t.accent, 0.85), borderTopWidth: 2, borderColor: t.accent }} />
                <Txt v="label" style={{ marginTop: 4, fontSize: 9 }}>
                  {i === 7 ? '7+' : i}
                </Txt>
              </View>
            ))}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 10, gap: 12, flexWrap: 'wrap' }}>
            <Txt v="small">{lands} lands</Txt>
            {Object.entries(colorCount).map(([c, v]) => (
              <View key={c} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Pip color={MANA_COLOR[c]} />
                <Txt v="small">{v}</Txt>
              </View>
            ))}
          </View>
          {missing > 0 && (
            <Txt v="bodyBold" color={t.value} style={{ marginTop: 8 }}>
              Short {missing} card{missing > 1 ? 's' : ''} you don't own yet.
            </Txt>
          )}
        </Panel>

        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
          <Btn title="Add from collection" onPress={() => setPicker(true)} style={{ flex: 2 }} />
          <Btn title="Export" kind="ghost" style={{ flex: 1 }} onPress={() => shareText(deck.name, toDeckList(deck.entries))} />
        </View>

        {groups.length === 0 && <Empty rune="tiwaz" title="Empty deck" text="Add cards you've filed into your collections." />}
        {groups.map(([g, entries]) => (
          <View key={g} style={{ marginBottom: 14 }}>
            <Txt v="label" style={{ marginBottom: 4 }}>
              {g.toUpperCase()} · {entries.reduce((x, e) => x + e.qty, 0)}
            </Txt>
            {entries.map((e) => (
              <View key={e.key} style={[s.row, { borderColor: t.line }]}>
                <CardArt card={e.card} width={30} zoomable />
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                    <Txt v="bodyBold" numberOfLines={1}>
                      {e.card.name}
                    </Txt>
                    {e.card.foil ? <Sparkle size={9} color={t.accent} /> : null}
                  </View>
                  <Txt v="small" color={(owned[e.key] ?? 0) < e.qty ? t.value : t.dim}>
                    own {owned[e.key] ?? 0} · {money(e.card.priceUsd)}
                  </Txt>
                </View>
                <Qty qty={e.qty} onMinus={() => setQty(deck.id, e.card, e.qty - 1)} onPlus={() => setQty(deck.id, e.card, Math.min(maxCopies(deck.format, e.card), e.qty + 1))} />
              </View>
            ))}
          </View>
        ))}
      </ScrollView>
      <Picker visible={picker} onClose={() => setPicker(false)} deck={deck} owned={owned} />
    </View>
  );
}

function Picker({ visible, onClose, deck, owned }: { visible: boolean; onClose: () => void; deck: Deck; owned: Record<string, number> }) {
  const t = useTheme();
  const collections = useStore((s) => s.collections);
  const setQty = useStore((s) => s.setDeckQty);
  const [colId, setColId] = useState<string | 'all'>('all');
  const [q, setQ] = useState('');

  const cards = useMemo(() => {
    const seen = new Map<string, ScannedCard>();
    collections.filter((c) => colId === 'all' || c.id === colId).forEach((col) => col.cards.forEach((c) => !seen.has(printKey(c)) && seen.set(printKey(c), c)));
    return [...seen.values()].filter((c) => !q || c.name.toLowerCase().includes(q.toLowerCase())).sort((a, b) => a.name.localeCompare(b.name));
  }, [collections, colId, q]);

  return (
    <Sheet visible={visible} onClose={onClose} title="Add from your collection">
      <Input placeholder="Search your cards" value={q} onChangeText={setQ} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10, flexGrow: 0 }}>
        <Chip label="Everything" active={colId === 'all'} onPress={() => setColId('all')} />
        {collections.map((c) => (
          <Chip key={c.id} label={c.name} color={c.color} active={colId === c.id} onPress={() => setColId(c.id)} />
        ))}
      </ScrollView>
      <FlatList
        data={cards}
        keyExtractor={(c) => printKey(c)}
        style={{ maxHeight: 380 }}
        ListEmptyComponent={
          <Txt v="flavor" style={{ padding: 20, textAlign: 'center' }}>
            Nothing here yet. File some scans into a collection first.
          </Txt>
        }
        renderItem={({ item }) => {
          const key = printKey(item);
          const inDeck = deck.entries.find((e) => e.key === key)?.qty ?? 0;
          return (
            <View style={[s.row, { borderColor: t.line }]}>
              <CardArt card={item} width={30} />
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Txt v="bodyBold" numberOfLines={1}>
                  {item.name}
                </Txt>
                <Txt v="small">
                  {item.setCode}
                  {item.foil ? ' · foil' : ''} · own {owned[key] ?? 0}
                </Txt>
              </View>
              <Qty qty={inDeck} onMinus={() => setQty(deck.id, item, inDeck - 1)} onPlus={() => setQty(deck.id, item, Math.min(maxCopies(deck.format, item), inDeck + 1))} />
            </View>
          );
        }}
      />
      <Btn title="Done" onPress={onClose} style={{ marginTop: 12 }} />
    </Sheet>
  );
}

function Qty({ qty, onMinus, onPlus }: { qty: number; onMinus: () => void; onPlus: () => void }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <Pressable onPress={onMinus} style={[s.qtyBtn, { borderColor: t.line }]} hitSlop={6}>
        <Txt v="bodyBold" style={{ fontSize: 18, marginTop: -2 }}>
          −
        </Txt>
      </Pressable>
      <Txt v="bodyBold" color={qty ? t.ink : t.dim} style={{ width: 22, textAlign: 'center' }}>
        {qty}
      </Txt>
      <Pressable onPress={onPlus} style={[s.qtyBtn, { borderColor: t.accent, backgroundColor: alpha(t.accent, 0.14) }]} hitSlop={6}>
        <Txt v="bodyBold" style={{ fontSize: 18, marginTop: -2 }} color={t.accent}>
          +
        </Txt>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  curve: { flexDirection: 'row', alignItems: 'flex-end', height: 96 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1 },
  qtyBtn: { width: 30, height: 30, borderRadius: 3, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
