import React from 'react';
import { ScrollView, Share, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { alpha, useTheme } from '../theme';
import { Btn, Txt } from './ui';
import { APP_VERSION } from '../services/updates';

/**
 * Shown on the start after a crash, before the camera or anything else starts,
 * so a crash can't repeat itself straight away. The report can be shared as text.
 */
export function CrashReport({ report, onContinue }: { report: string; onContinue: () => void }) {
  const t = useTheme();
  const text = `TCGScanFaox ${APP_VERSION} crash report\n\n${report}`;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }}>
      <View style={s.wrap}>
        <Txt v="title">TCGScanFaox closed unexpectedly</Txt>
        <Txt style={{ marginTop: 8, color: t.faded }}>
          Sorry about that. Auto-scan is paused so it can't happen again straight away; turn it back on in Profile once things are fixed. Sending this report helps get it fixed.
        </Txt>
        <ScrollView style={[s.box, { borderColor: alpha(t.accent, 0.4), backgroundColor: alpha(t.panel, 0.9) }]}>
          <Txt v="small">
            {text}
          </Txt>
        </ScrollView>
        <Btn title="Send report" kind="gold" onPress={() => Share.share({ message: text }).catch(() => {})} />
        <Btn title="Carry on" kind="ghost" style={{ marginTop: 10 }} onPress={onContinue} />
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, padding: 20 },
  box: { flex: 1, marginVertical: 16, padding: 12, borderWidth: 1, borderRadius: 6 },
});
