import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { ScannedCard } from '../types';
import { F, MANA_COLOR, RARITY_COLOR } from '../theme';
import { Rune } from './Runes';
import { openViewer } from './viewerStore';

interface Props {
  card: ScannedCard;
  width: number;
  style?: ViewStyle;
  glow?: string;
  /** tap opens the full-size picture */
  zoomable?: boolean;
  /** use the large image (viewer) */
  large?: boolean;
  /** show the back face of a double-faced card */
  back?: boolean;
}

/**
 * Card picture. Real art streams from Scryfall's image CDN (every printed card
 * has one) and is cached on disk by expo-image, so a card you've seen once
 * loads instantly and works offline after. If there's no image yet, or it
 * fails to load, we draw a frame with "Art coming soon" instead.
 */
export default function CardArt({ card, width, style, glow, zoomable, large, back }: Props) {
  const [failed, setFailed] = useState(false);
  const h = width * 1.395;
  const radius = width * 0.048;
  // thumbnails pull the small scan (≈10 KB) so long lists stay fast; the viewer pulls the large one
  const thumb = width <= 80;
  const uri = back
    ? large ? card.imageBackLarge ?? card.imageBack : card.imageBack
    : large ? card.imageLarge ?? card.image : thumb ? card.imageSmall ?? card.image : card.image;
  useEffect(() => setFailed(false), [uri]);

  const body = (
    <View
      style={[
        { width, height: h, borderRadius: radius, overflow: 'hidden', backgroundColor: '#15110d', borderWidth: glow ? 2 : 0, borderColor: glow },
        glow ? { shadowColor: glow, shadowOpacity: 0.9, shadowRadius: 18, elevation: 14 } : null,
        style,
      ]}
    >
      {uri && !failed ? (
        <Image
          source={{ uri }}
          style={{ width: '100%', height: '100%' }}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={140}
          recyclingKey={uri}
          onError={() => setFailed(true)}
        />
      ) : (
        <ComingSoon card={card} width={width} radius={radius} />
      )}
      {card.foil && <HoloSweep width={width} height={h} />}
    </View>
  );

  if (!zoomable) return body;
  return (
    <Pressable onPress={() => openViewer(card)} style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.97 : 1 }] })}>
      {body}
    </Pressable>
  );
}

/** Stand-in frame: still tells you the name, cost, type and set at a glance. */
function ComingSoon({ card, width, radius }: { card: ScannedCard; width: number; radius: number }) {
  const main = card.colors.length === 1 ? MANA_COLOR[card.colors[0]] : card.colors.length > 1 ? '#D9B95B' : MANA_COLOR.C;
  const tiny = width < 60;
  return (
    <LinearGradient colors={['#3A2E22', '#1E1710']} style={{ flex: 1, padding: width * 0.05 }}>
      <View style={[styles.frame, { borderColor: main, borderRadius: radius * 0.6 }]}>
        <View style={[styles.bar, { backgroundColor: main + '33' }]}>
          <Text numberOfLines={1} style={{ color: '#fff', flex: 1, fontSize: width * 0.068, fontFamily: F.bodyBold }}>
            {card.name}
          </Text>
          {!tiny && <Text style={{ color: '#ddd', fontSize: width * 0.05 }}>{card.manaCost.replace(/[{}]/g, '')}</Text>}
        </View>
        <LinearGradient colors={[main + 'AA', main + '22']} style={styles.art}>
          <View style={{ opacity: 0.32 }}>
            <Rune name="ingwaz" size={width * (tiny ? 0.42 : 0.26)} color="#000" weight={2.4} />
          </View>
          {!tiny && (
            <Text style={{ fontFamily: F.fellItalic, color: '#ffffffcc', fontSize: Math.max(9, width * 0.06), marginTop: width * 0.02 }}>Art coming soon</Text>
          )}
        </LinearGradient>
        <View style={[styles.bar, { backgroundColor: main + '22' }]}>
          <Text numberOfLines={1} style={{ color: '#eee', fontSize: width * 0.048, flex: 1, fontFamily: F.body }}>
            {card.typeLine}
          </Text>
          <View style={{ width: width * 0.05, height: width * 0.05, transform: [{ rotate: '45deg' }], backgroundColor: RARITY_COLOR[card.rarity] }} />
        </View>
        <View style={{ flex: 1 }} />
        <Text style={{ color: '#aaa', fontSize: width * 0.04, marginTop: 4, fontFamily: F.body }}>
          {card.collectorNumber} {card.rarity[0].toUpperCase()} · {card.setCode}
        </Text>
      </View>
    </LinearGradient>
  );
}

function HoloSweep({ width, height }: { width: number; height: number }) {
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(t, { toValue: 1, duration: 2200, easing: Easing.inOut(Easing.quad), useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, []);
  const translateX = t.interpolate({ inputRange: [0, 1], outputRange: [-width * 1.6, width * 1.6] });
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>
      <LinearGradient colors={['#ff00cc1c', '#00e5ff1c', '#fff7001c']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <Animated.View style={{ position: 'absolute', top: -height * 0.2, width: width * 0.9, height: height * 1.4, transform: [{ translateX }, { rotate: '20deg' }] }}>
        <LinearGradient colors={['transparent', '#ffffff40', '#b4f8ff55', '#ffb3f655', 'transparent']} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={{ flex: 1 }} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, borderWidth: 2, padding: 6 },
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6, paddingVertical: 4, borderRadius: 4, gap: 4 },
  art: { height: '45%', marginVertical: 6, borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
});
