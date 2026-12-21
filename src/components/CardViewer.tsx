import React, { useEffect, useRef, useState } from 'react';
import { Animated, Dimensions, Easing, Linking, Modal, Pressable, StyleSheet, View } from 'react-native';
import { ScannedCard } from '../types';
import { money, RARITY_COLOR, useTheme } from '../theme';
import CardArt from './CardArt';
import { Btn, Txt } from './ui';
import { Sparkle } from './Runes';

import { closeViewer as close, useViewer } from './viewerStore';

const { width: SW, height: SH } = Dimensions.get('window');
const W = Math.min(SW - 36, (SH - 260) / 1.395, 520);

/** Full-size card picture. Tap anywhere to close; double-faced cards can flip. */
export default function CardViewer() {
  const t = useTheme();
  const card = useViewer((s) => s.card);
  const [backSide, setBackSide] = useState(false);
  const pop = useRef(new Animated.Value(0)).current;
  const flip = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!card) return;
    setBackSide(false);
    flip.setValue(0);
    pop.setValue(0);
    Animated.spring(pop, { toValue: 1, friction: 7, tension: 70, useNativeDriver: true }).start();
  }, [card?.uid]);

  const doFlip = () => {
    Animated.timing(flip, { toValue: 0.5, duration: 160, easing: Easing.in(Easing.quad), useNativeDriver: true }).start(() => {
      setBackSide((b) => !b);
      flip.setValue(-0.5);
      Animated.timing(flip, { toValue: 0, duration: 180, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
    });
  };

  if (!card) return null;
  const scale = pop.interpolate({ inputRange: [0, 1], outputRange: [0.82, 1] });
  const rotateY = flip.interpolate({ inputRange: [-0.5, 0, 0.5], outputRange: ['-90deg', '0deg', '90deg'] });
  const scry = card.id.startsWith('mock-') ? null : `https://scryfall.com/search?q=${encodeURIComponent(`!"${card.name}" set:${card.setCode.toLowerCase()} cn:${card.collectorNumber}`)}`;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={close}>
      <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: '#000000E6' }]} onPress={close} />
      <View pointerEvents="box-none" style={s.center}>
        <Animated.View style={{ opacity: pop, transform: [{ perspective: 1000 }, { scale }, { rotateY }] }}>
          <Pressable onPress={close}>
            <CardArt card={card} width={W} large back={backSide} style={{ borderRadius: W * 0.045 }} />
          </Pressable>
        </Animated.View>

        <View style={{ width: W, marginTop: 16 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
            <View style={{ flex: 1 }}>
              <Txt v="title" style={{ fontSize: 20 }} numberOfLines={1}>
                {card.name}
              </Txt>
              <Txt v="small" style={{ marginTop: 2 }}>
                {card.setName} · {card.setCode} #{card.collectorNumber}
                {card.artist ? ` · art by ${card.artist}` : ''}
              </Txt>
            </View>
            <Txt v="num" color={t.value} style={{ fontSize: 24 }}>
              {money(card.priceUsd)}
            </Txt>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 }}>
            <Txt v="label" color={RARITY_COLOR[card.rarity]}>
              {card.rarity.toUpperCase()}
            </Txt>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              {card.foil ? <Sparkle size={9} color={t.accent} /> : null}
              <Txt v="label" color={card.foil ? t.accent : t.faded}>
                {card.foil ? 'FOIL' : 'NON-FOIL'}
              </Txt>
            </View>
            {card.condition && card.condition !== 'NM' ? <Txt v="label">{card.condition}</Txt> : null}
          </View>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
            {card.imageBack ? <Btn title={backSide ? 'Front' : 'Flip'} kind="ghost" style={{ flex: 1 }} onPress={doFlip} /> : null}
            {scry ? <Btn title="Scryfall" kind="ghost" style={{ flex: 1 }} onPress={() => Linking.openURL(scry)} /> : null}
            <Btn title="Close" style={{ flex: 1 }} onPress={close} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 18 },
});
