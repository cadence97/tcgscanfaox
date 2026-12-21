import React, { ReactNode } from 'react';
import {
  ImageBackground,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { alpha, displayFont, F, useTheme } from '../theme';
import { Flourish, Rune } from './Runes';
import { BackdropFx } from './BackdropFx';

const GRAIN = require('../../assets/grain.png');

type Variant = 'display' | 'title' | 'label' | 'body' | 'bodyBold' | 'flavor' | 'num' | 'small';

/** Every piece of text goes through here so fonts follow the theme. */
export function Txt({ v = 'body', style, children, color, numberOfLines }: { v?: Variant; style?: StyleProp<TextStyle>; children: ReactNode; color?: string; numberOfLines?: number }) {
  const t = useTheme();
  const base: TextStyle = {
    display: { fontFamily: displayFont(t, true), fontSize: 26, color: t.ink, letterSpacing: 0.4 },
    title: { fontFamily: displayFont(t), fontSize: 17, color: t.ink, letterSpacing: 0.2 },
    label: { fontFamily: F.cinzel, fontSize: 10, color: t.faded, letterSpacing: 1.6 },
    body: { fontFamily: F.body, fontSize: 15, color: t.ink, lineHeight: 21 },
    bodyBold: { fontFamily: F.bodyBold, fontSize: 15, color: t.ink },
    flavor: { fontFamily: F.fellItalic, fontSize: 14, color: t.faded, lineHeight: 19 },
    num: { fontFamily: F.bodyBlack, fontSize: 18, color: t.ink },
    small: { fontFamily: F.body, fontSize: 12, color: t.dim },
  }[v];
  return (
    <Text numberOfLines={numberOfLines} style={[base, color ? { color } : null, style]}>
      {children}
    </Text>
  );
}

/** Page background: vignette + paper grain. */
export function Backdrop({ children }: { children: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <LinearGradient colors={[t.bg2, t.bg, t.bg]} locations={[0, 0.45, 1]} style={StyleSheet.absoluteFill} />
      <ImageBackground source={GRAIN} resizeMode="repeat" style={[StyleSheet.absoluteFill, { opacity: t.grain }]} imageStyle={{ resizeMode: 'repeat' }} />
      <BackdropFx key={t.id} t={t} />
      {children}
    </View>
  );
}

/** A framed panel: outer hairline + inset hairline, like an old card border. */
export function Panel({ children, style, wrap, onPress, edge }: { children: ReactNode; style?: StyleProp<ViewStyle>; wrap?: StyleProp<ViewStyle>; onPress?: () => void; edge?: string }) {
  const t = useTheme();
  const inner = (
    <View style={[{ backgroundColor: t.panel, borderWidth: 1, borderColor: t.line, borderRadius: 6, padding: 3 }, wrap]}>
      <View style={[{ borderWidth: 1, borderColor: alpha(t.panelHi, 0.9), borderRadius: 4, padding: 13 }, edge ? { borderLeftWidth: 3, borderLeftColor: edge } : null, style]}>{children}</View>
    </View>
  );
  return onPress ? (
    <Pressable onPress={onPress} style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}>
      {inner}
    </Pressable>
  ) : (
    inner
  );
}

export function Btn({
  title,
  onPress,
  kind = 'primary',
  style,
  disabled,
}: {
  title: string;
  onPress?: () => void;
  kind?: 'primary' | 'ghost' | 'gold' | 'danger';
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
}) {
  const t = useTheme();
  const fill = kind === 'primary' ? t.accent : kind === 'gold' ? t.value : kind === 'danger' ? t.bad : 'transparent';
  const fg = kind === 'ghost' ? t.ink : t.bg;
  return (
    <Pressable onPress={onPress} disabled={disabled} style={({ pressed }) => [{ opacity: disabled ? 0.35 : pressed ? 0.8 : 1 }, style]}>
      <View style={[st.btnOuter, { borderColor: kind === 'ghost' ? t.line : fill }]}>
        <View style={[st.btn, { backgroundColor: fill, borderColor: kind === 'ghost' ? alpha(t.panelHi, 0.9) : alpha('#000000', 0.25) }]}>
          <Text style={{ fontFamily: F.cinzel, fontSize: 13, letterSpacing: 1.4, color: fg }}>{title.toUpperCase()}</Text>
        </View>
      </View>
    </Pressable>
  );
}

export function Chip({ label, active, onPress, color }: { label: string; active?: boolean; onPress?: () => void; color?: string }) {
  const t = useTheme();
  const c = color ?? t.accent;
  return (
    <Pressable onPress={onPress} style={[st.chip, { borderColor: active ? c : t.line, backgroundColor: active ? alpha(c, 0.16) : 'transparent' }]}>
      <Text style={{ fontFamily: F.bodyBold, fontSize: 13, color: active ? t.ink : t.faded }}>{label}</Text>
    </Pressable>
  );
}

export function Sheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title?: string; children: ReactNode }) {
  const t = useTheme();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <Pressable style={{ flex: 1, backgroundColor: '#000000B0' }} onPress={onClose} />
        <View style={[st.sheet, { backgroundColor: t.panel, borderColor: t.line }]}>
          <ImageBackground source={GRAIN} resizeMode="repeat" style={[StyleSheet.absoluteFill, { opacity: t.grain * 0.7 }]} />
          <View style={{ alignItems: 'center', marginBottom: 12 }}>
            <Flourish width={120} color={t.accent} />
          </View>
          {title ? (
            <Txt v="title" style={{ fontSize: 20, marginBottom: 14 }}>
              {title}
            </Txt>
          ) : null}
          {children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function Input(props: TextInputProps & { label?: string }) {
  const t = useTheme();
  return (
    <View style={{ marginBottom: 12 }}>
      {props.label ? (
        <Txt v="label" style={{ marginBottom: 6 }}>
          {props.label.toUpperCase()}
        </Txt>
      ) : null}
      <TextInput
        placeholderTextColor={t.dim}
        {...props}
        style={[{ backgroundColor: alpha(t.bg, 0.7), borderWidth: 1, borderColor: t.line, borderRadius: 4, color: t.ink, paddingHorizontal: 12, paddingVertical: 11, fontSize: 16, fontFamily: F.body }, props.style]}
      />
    </View>
  );
}

export function ScreenHeader({ title, flavor, right, back }: { title: string; flavor?: string; right?: ReactNode; back?: { label: string; onPress: () => void } }) {
  const t = useTheme();
  return (
    <View style={{ paddingHorizontal: 18, paddingTop: 6, paddingBottom: 10 }}>
      {back ? (
        <Pressable onPress={back.onPress} hitSlop={12} style={{ marginBottom: 6 }}>
          <Txt v="label" color={t.accent}>
            ‹ {back.label.toUpperCase()}
          </Txt>
        </Pressable>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}>
          <Txt v="display">{title}</Txt>
          {flavor ? (
            <Txt v="flavor" style={{ marginTop: 2 }}>
              {flavor}
            </Txt>
          ) : null}
        </View>
        {right}
      </View>
      <View style={{ height: 1, backgroundColor: t.line, marginTop: 10 }} />
      <View style={{ height: 1, backgroundColor: alpha(t.line, 0.5), marginTop: 2, width: '62%' }} />
    </View>
  );
}

export function Empty({ rune, title, text }: { rune: string; title: string; text: string }) {
  const t = useTheme();
  return (
    <View style={{ alignItems: 'center', paddingVertical: 48, paddingHorizontal: 30 }}>
      <View style={{ width: 76, height: 76, borderRadius: 38, borderWidth: 1, borderColor: t.line, alignItems: 'center', justifyContent: 'center', marginBottom: 14 }}>
        <Rune name={rune} size={40} color={t.dim} />
      </View>
      <Txt v="title" style={{ marginBottom: 6, textAlign: 'center' }}>
        {title}
      </Txt>
      <Txt v="flavor" style={{ textAlign: 'center' }}>
        {text}
      </Txt>
    </View>
  );
}

const st = StyleSheet.create({
  btnOuter: { borderWidth: 1, borderRadius: 5, padding: 2 },
  btn: { borderWidth: 1, borderRadius: 3, paddingVertical: 12, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  chip: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 3, borderWidth: 1, marginRight: 8 },
  sheet: { borderTopLeftRadius: 14, borderTopRightRadius: 14, padding: 20, paddingTop: 14, paddingBottom: 34, borderTopWidth: 1, borderLeftWidth: 1, borderRightWidth: 1, maxHeight: '88%', overflow: 'hidden' },
});
