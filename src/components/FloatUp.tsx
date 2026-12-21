import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Text } from 'react-native';
import { F } from '../theme';

/** "+$4.50" that pops off the ledger and drifts up as each card lands. */
export default function FloatUp({ text, color, onDone, big }: { text: string; color: string; onDone: () => void; big?: boolean }) {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(a, { toValue: 1, duration: big ? 1400 : 1000, easing: Easing.out(Easing.quad), useNativeDriver: true }).start(onDone);
  }, []);
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: '42%',
        top: 30,
        opacity: a.interpolate({ inputRange: [0, 0.15, 0.7, 1], outputRange: [0, 1, 1, 0] }),
        transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [8, -14] }) }, { scale: a.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0.6, big ? 1.25 : 1, 1] }) }],
      }}
    >
      <Text style={{ fontFamily: F.bodyBlack, fontSize: big ? 22 : 16, color, textShadowColor: '#000', textShadowRadius: 6 }}>{text}</Text>
    </Animated.View>
  );
}
