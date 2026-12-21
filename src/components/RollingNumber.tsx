import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleProp, TextStyle } from 'react-native';
import { Txt } from './ui';

/** A number that rolls up (or down) to its new value, like a slot counter. */
export default function RollingNumber({ value, format, style, color, v = 'num', duration = 650, from }: { value: number; format: (n: number) => string; style?: StyleProp<TextStyle>; color?: string; v?: 'num' | 'bodyBold'; duration?: number; from?: number }) {
  const anim = useRef(new Animated.Value(from ?? value)).current;
  const [shown, setShown] = useState(from ?? value);
  useEffect(() => {
    const id = anim.addListener(({ value: x }) => setShown(x));
    return () => anim.removeListener(id);
  }, []);
  useEffect(() => {
    Animated.timing(anim, { toValue: value, duration, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [value]);
  return (
    <Txt v={v} style={style} color={color}>
      {format(shown)}
    </Txt>
  );
}
