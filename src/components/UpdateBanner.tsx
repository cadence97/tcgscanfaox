import React from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { alpha, useTheme } from '../theme';
import { Txt } from './ui';
import { useUpdate } from '../services/updates';

/** A slim scroll across the top when a newer TCGScanFaox is on GitHub. */
export function UpdateBanner() {
  const t = useTheme();
  const { latest, url, dismissed, dismiss } = useUpdate();
  if (!latest || !url || dismissed) return null;
  return (
    <View style={[s.wrap, { backgroundColor: alpha(t.value, 0.16), borderColor: alpha(t.value, 0.5) }]}>
      <Pressable style={{ flex: 1 }} onPress={() => Linking.openURL(url)} accessibilityRole="link">
        <Txt v="bodyBold" color={t.value}>
          TCGScanFaox {latest} is out
        </Txt>
        <Txt v="small">Tap to download the update. Your collection stays.</Txt>
      </Pressable>
      <Pressable onPress={dismiss} hitSlop={12} accessibilityLabel="Hide update notice">
        <Txt v="bodyBold" color={t.faded}>
          ✕
        </Txt>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 12, marginTop: 6, marginBottom: 2, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 10, borderWidth: 1 },
});
