import React, { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useStore } from '../store';
import { ScannedCard } from '../types';
import { alpha, money, useTheme } from '../theme';
import { Btn, Input, Sheet, Txt } from './ui';

/** File the session into one or more collections (or start a new one right here). */
export default function SaveSheet({ visible, cards, onClose, onSaved }: { visible: boolean; cards: ScannedCard[]; onClose: () => void; onSaved: (names: string[]) => void }) {
  const t = useTheme();
  const collections = useStore((s) => s.collections);
  const createCollection = useStore((s) => s.createCollection);
  const addToCollections = useStore((s) => s.addToCollections);
  const [picked, setPicked] = useState<string[]>([]);
  const [newName, setNewName] = useState('');
  const value = cards.reduce((s, c) => s + (c.priceUsd ?? 0), 0);

  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const create = () => {
    if (!newName.trim()) return;
    const id = createCollection(newName);
    setPicked((p) => [...p, id]);
    setNewName('');
  };

  return (
    <Sheet visible={visible} onClose={onClose} title={`File ${cards.length} cards`}>
      <Txt v="flavor" style={{ marginTop: -8, marginBottom: 14 }}>
        {money(value)} worth. Pick as many piles as you like.
      </Txt>
      <ScrollView style={{ maxHeight: 260 }}>
        {collections.length === 0 && (
          <Txt v="small" style={{ marginBottom: 12 }}>
            No collections yet. Name your first one below.
          </Txt>
        )}
        {collections.map((col) => {
          const on = picked.includes(col.id);
          return (
            <Pressable
              key={col.id}
              onPress={() => toggle(col.id)}
              style={{ flexDirection: 'row', alignItems: 'center', padding: 12, borderRadius: 4, marginBottom: 6, backgroundColor: on ? alpha(col.color, 0.14) : 'transparent', borderWidth: 1, borderColor: on ? col.color : t.line }}
            >
              <View style={{ width: 4, height: 22, backgroundColor: col.color, marginRight: 12 }} />
              <Txt v="bodyBold" style={{ flex: 1 }}>
                {col.name}
              </Txt>
              <Txt v="small" style={{ marginRight: 12 }}>
                {col.cards.length} cards
              </Txt>
              <View style={{ width: 18, height: 18, borderWidth: 1.5, borderColor: on ? col.color : t.dim, transform: [{ rotate: '45deg' }], alignItems: 'center', justifyContent: 'center' }}>
                {on ? <View style={{ width: 8, height: 8, backgroundColor: col.color }} /> : null}
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start', marginTop: 8 }}>
        <View style={{ flex: 1 }}>
          <Input placeholder="New collection, e.g. Trade binder" value={newName} onChangeText={setNewName} onSubmitEditing={create} />
        </View>
        <Btn title="Add" kind="ghost" onPress={create} />
      </View>
      <Btn
        title={picked.length ? `File into ${picked.length} pile${picked.length > 1 ? 's' : ''}` : 'Pick a collection'}
        disabled={!picked.length}
        onPress={() => {
          addToCollections(picked, cards);
          const names = collections.filter((c) => picked.includes(c.id)).map((c) => c.name);
          setPicked([]);
          onSaved(names);
        }}
      />
    </Sheet>
  );
}
