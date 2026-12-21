import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, View } from 'react-native';
import { ScannedCard, Condition } from '../types';
import { CONDITION_MULT, withPrice } from '../store';
import { autocomplete, printsOf } from '../services/scryfall';
import { printingsFor, searchOther } from '../games/identify';
import { FINISH_LABEL, GAME_NAME } from '../games/types';
import { mockNames, mockPrints } from '../services/mockCards';
import { alpha, money, RARITY_COLOR, useTheme } from '../theme';
import CardArt from './CardArt';
import { Btn, Chip, Input, Sheet, Txt } from './ui';

const CONDS: Condition[] = ['NM', 'LP', 'MP', 'HP', 'DMG'];

/**
 * "That's not right" — fix a scan the camera got wrong (blurry frame, glare,
 * similar art). Change the name, pick the exact printing/set, flip foil, grade it.
 */
export default function AmendSheet({ card, onClose, onSave, onDiscard }: { card: ScannedCard | null; onClose: () => void; onSave: (c: ScannedCard) => void; onDiscard: () => void }) {
  const t = useTheme();
  const [draft, setDraft] = useState<ScannedCard | null>(card);
  const [q, setQ] = useState('');
  const [names, setNames] = useState<string[]>([]);
  const [prints, setPrints] = useState<ScannedCard[]>([]);
  const [loading, setLoading] = useState(false);
  const deb = useRef<any>(null);

  useEffect(() => {
    setDraft(card);
    setQ('');
    setNames([]);
    if (card) loadPrints(card.name, card);
  }, [card?.uid]);

  async function loadPrints(name: string, keep?: ScannedCard): Promise<ScannedCard[]> {
    setLoading(true);
    let list: ScannedCard[] = [];
    const other = keep?.game && keep.game !== 'mtg' ? keep : draft?.game && draft.game !== 'mtg' ? draft : null;
    try {
      list = other ? await printingsFor(keep ?? other) : await printsOf(name);
    } catch {
      list = other ? [] : mockPrints(name);
    }
    if (keep && !list.find((p) => p.id === keep.id)) list = [keep, ...list];
    setPrints(list);
    setLoading(false);
    return list;
  }

  function onType(v: string) {
    setQ(v);
    clearTimeout(deb.current);
    deb.current = setTimeout(async () => {
      try {
        if (draft?.game && draft.game !== 'mtg') {
          // other games: search shows printings straight away (no name list step)
          const found = await searchOther(draft.game, v);
          setPrints(found);
          setNames([]);
          return;
        }
        setNames(await autocomplete(v));
      } catch {
        setNames(mockNames(v));
      }
    }, 280);
  }

  function choosePrint(p: ScannedCard) {
    if (!draft) return;
    if (p.game && p.game !== 'mtg') {
      const f = draft.finish && p.finishes?.includes(draft.finish) ? draft.finish : p.finish;
      setDraft(withPrice({ ...p, uid: draft.uid, finish: f, condition: draft.condition, scannedAt: draft.scannedAt, single: draft.single, needsCheck: false, lang: draft.lang, langFactor: draft.langFactor, marks: draft.marks }));
      return;
    }
    // a printing that only exists in one finish (★ foils, FNM promos) takes that finish
    const foil = p.finishes?.length === 1 ? p.finishes[0] !== 'normal' : draft.foil;
    setDraft(withPrice({ ...p, uid: draft.uid, foil, condition: draft.condition, scannedAt: draft.scannedAt, needsCheck: false, lang: draft.lang, langFactor: draft.langFactor, marks: draft.marks }));
  }

  if (!draft) return null;
  const set = (patch: Partial<ScannedCard>) => setDraft(withPrice({ ...draft, ...patch }));

  return (
    <Sheet visible={!!card} onClose={onClose} title="Fix this scan">
      <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={{ flexDirection: 'row', gap: 14, marginBottom: 14 }}>
          <CardArt card={draft} width={92} />
          <View style={{ flex: 1, justifyContent: 'center' }}>
            <Txt v="title" numberOfLines={2}>
              {draft.name}
            </Txt>
            <Txt v="small" style={{ marginTop: 3 }}>
              {draft.setName} · {draft.setCode} #{draft.collectorNumber}
            </Txt>
            {(draft.variant || (draft.game && draft.game !== 'mtg')) && (
              <Txt v="small" color={t.accent} style={{ marginTop: 3 }}>
                {[draft.game && draft.game !== 'mtg' ? GAME_NAME[draft.game] : null, draft.variant, draft.era].filter(Boolean).join(' · ')}
              </Txt>
            )}
            {draft.needsCheck && (
              <Txt v="small" color={t.value} style={{ marginTop: 3 }}>
                Check the printing: more than one version shares this code.
              </Txt>
            )}
            <Txt v="label" color={RARITY_COLOR[draft.rarity]} style={{ marginTop: 6 }}>
              {(draft.rarityText ?? draft.rarity).toUpperCase()}
            </Txt>
            <Txt v="num" color={t.value} style={{ marginTop: 6, fontSize: 22 }}>
              {money(draft.priceUsd)}
            </Txt>
          </View>
        </View>

        <Input
          label="Wrong card? Search the right one"
          placeholder={draft.game === 'onepiece' ? 'Card code, e.g. OP05-119' : 'Start typing a card name…'} value={q} onChangeText={onType} autoCorrect={false} />
        {names.length > 0 && (
          <View style={{ marginTop: -6, marginBottom: 12, borderWidth: 1, borderColor: t.line, borderRadius: 4 }}>
            {names.map((n, i) => (
              <Pressable
                key={n}
                onPress={() => {
                  setNames([]);
                  setQ(n);
                  loadPrints(n).then((list) => list[0] && choosePrint(list[0]));
                }}
                style={{ padding: 11, borderTopWidth: i ? 1 : 0, borderColor: t.line }}
              >
                <Txt>{n}</Txt>
              </Pressable>
            ))}
          </View>
        )}

        {card?.alternatives?.length ? (
          <>
            <Txt v="label" style={{ marginBottom: 8 }} color={t.accent}>
              CLOSE MATCHES · THE SCANNER'S BEST GUESSES
            </Txt>
            <FlatList
              horizontal
              data={[card, ...card.alternatives]}
              keyExtractor={(p) => `close-${p.id}`}
              showsHorizontalScrollIndicator={false}
              style={{ marginBottom: 14, flexGrow: 0 }}
              contentContainerStyle={{ gap: 8 }}
              renderItem={({ item, index }) => {
                const on = item.id === draft.id;
                return (
                  <Pressable onPress={() => choosePrint({ ...item, alternatives: undefined })} style={{ width: 84, padding: 4, borderWidth: 1, borderRadius: 4, borderColor: on ? t.accent : t.line, backgroundColor: on ? alpha(t.accent, 0.12) : 'transparent' }}>
                    <CardArt card={item} width={74} />
                    <Txt v="label" style={{ marginTop: 4, fontSize: 9 }} color={on ? t.ink : t.faded}>
                      {index === 0 ? 'SCANNED · ' : ''}
                      {item.setCode} #{item.collectorNumber}
                    </Txt>
                    <Txt v="small" numberOfLines={2} style={{ fontSize: 9 }} color={t.accent}>
                      {[item.variant, item.watermark ? `${item.watermark.toUpperCase()} watermark` : null, item.year].filter(Boolean).join(' · ')}
                    </Txt>
                    <Txt v="small" color={t.value}>
                      {money(item.priceUsd ?? item.priceNonfoil ?? item.priceFoil)}
                    </Txt>
                  </Pressable>
                );
              }}
            />
          </>
        ) : null}

        <Txt v="label" style={{ marginBottom: 8 }}>
          ALL PRINTINGS {loading ? '' : `(${prints.length})`}
        </Txt>
        {loading ? (
          <ActivityIndicator color={t.accent} style={{ marginVertical: 14 }} />
        ) : (
          <FlatList
            horizontal
            data={prints}
            keyExtractor={(p) => p.id}
            showsHorizontalScrollIndicator={false}
            style={{ marginBottom: 14, flexGrow: 0 }}
            contentContainerStyle={{ gap: 8 }}
            renderItem={({ item }) => {
              const on = item.id === draft.id;
              return (
                <Pressable onPress={() => choosePrint(item)} style={{ width: 74, padding: 4, borderWidth: 1, borderRadius: 4, borderColor: on ? t.accent : t.line, backgroundColor: on ? alpha(t.accent, 0.12) : 'transparent' }}>
                  <CardArt card={item} width={64} />
                  <Txt v="label" style={{ marginTop: 4, fontSize: 9 }} color={on ? t.ink : t.faded}>
                    {item.setCode} #{item.collectorNumber}
                  </Txt>
                  {item.variant ? (
                    <Txt v="small" numberOfLines={2} style={{ fontSize: 9 }} color={t.accent}>
                      {item.variant}
                    </Txt>
                  ) : null}
                  <Txt v="small" color={t.value}>
                    {money(item.priceNonfoil ?? item.priceFoil)}
                  </Txt>
                </Pressable>
              );
            }}
          />
        )}

        <Txt v="label" style={{ marginBottom: 8 }}>
          FINISH
        </Txt>
        {draft.game && draft.game !== 'mtg' && draft.finishes?.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 14 }}>
            {draft.finishes.map((f) => (
              <Chip key={f} label={`${FINISH_LABEL[f]}  ${money(draft.finishPrices?.[f] ?? null)}`} active={(draft.finish ?? 'normal') === f} onPress={() => set({ finish: f, finishLocked: true })} />
            ))}
          </View>
        ) : (
          <View style={{ flexDirection: 'row', marginBottom: 14 }}>
            <Chip label={`Non-foil  ${money(draft.priceNonfoil)}`} active={!draft.foil} onPress={() => set({ foil: false, finishLocked: true })} />
            <Chip label={`Foil / holo  ${money(draft.priceFoil)}`} active={draft.foil} onPress={() => set({ foil: true, finishLocked: true })} />
          </View>
        )}

        <Txt v="label" style={{ marginBottom: 8 }}>
          CONDITION
        </Txt>
        <View style={{ flexDirection: 'row', marginBottom: 6 }}>
          {CONDS.map((c) => (
            <Chip key={c} label={c} active={(draft.condition ?? 'NM') === c} onPress={() => set({ condition: c })} />
          ))}
        </View>
        <Txt v="small" style={{ marginBottom: 18 }}>
          Price × {CONDITION_MULT[draft.condition ?? 'NM']} for {draft.condition ?? 'NM'}. Rough buylist-style discount.
        </Txt>

        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Btn title="Toss it" kind="ghost" style={{ flex: 1 }} onPress={onDiscard} />
          <Btn title="Save fix" style={{ flex: 2 }} onPress={() => onSave(draft)} />
        </View>
      </ScrollView>
    </Sheet>
  );
}
