import React, { useEffect, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { useStore } from '../store';
import { checkPrices, simulateSpike } from '../services/priceWatch';
import { money, useTheme } from '../theme';
import { Btn, Chip, Empty, Panel, Txt } from './ui';
import { Rune } from './Runes';

function ago(ms: number) {
  if (!ms) return 'never';
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
}

/** Price watch: cards in your hoard that climbed past your threshold. */
export default function Risers({ onToast }: { onToast: (m: string) => void }) {
  const t = useTheme();
  const alerts = useStore((s) => s.alerts);
  const last = useStore((s) => s.lastPriceCheck);
  const settings = useStore((s) => s.settings);
  const setSettings = useStore((s) => s.setSettings);
  const markSeen = useStore((s) => s.markAlertsSeen);
  const clear = useStore((s) => s.clearAlerts);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const id = setTimeout(markSeen, 1500);
    return () => clearTimeout(id);
  }, [alerts.length]);

  return (
    <FlatList
      data={alerts}
      keyExtractor={(a) => a.id}
      contentContainerStyle={{ padding: 14, paddingTop: 4, gap: 8 }}
      ListHeaderComponent={
        <Panel wrap={{ marginBottom: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ flex: 1 }}>
              <Txt v="bodyBold">Price watch {settings.priceWatch ? 'on' : 'off'}</Txt>
              <Txt v="small">Last checked {ago(last)}. Prices refresh once a day.</Txt>
            </View>
            <Pressable onPress={() => setSettings({ priceWatch: !settings.priceWatch })} hitSlop={8}>
              <Txt v="label" color={settings.priceWatch ? t.good : t.dim}>
                {settings.priceWatch ? 'ON' : 'OFF'}
              </Txt>
            </Pressable>
          </View>
          <Txt v="label" style={{ marginTop: 12, marginBottom: 6 }}>
            PING ME WHEN A CARD RISES
          </Txt>
          <View style={{ flexDirection: 'row' }}>
            {[10, 20, 50, 100].map((p) => (
              <Chip key={p} label={`+${p}%`} active={settings.watchPct === p} onPress={() => setSettings({ watchPct: p })} />
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
            <Btn
              title={busy ? 'Checking…' : 'Check prices now'}
              style={{ flex: 2 }}
              disabled={busy}
              onPress={async () => {
                setBusy(true);
                const r = await checkPrices(true);
                setBusy(false);
                onToast(!r ? "Couldn't reach Scryfall." : r.alerts.length ? `${r.alerts.length} riser${r.alerts.length > 1 ? 's' : ''} found` : `Checked ${r.checked} cards. Nothing jumped.`);
              }}
            />
            <Btn
              title="Test spike"
              kind="ghost"
              style={{ flex: 1 }}
              onPress={() => {
                const f = simulateSpike();
                onToast(f.length ? `${f[0].name} spiked (test)` : 'File a card worth 50c+ first');
              }}
            />
          </View>
        </Panel>
      }
      ListEmptyComponent={<Empty rune="sowilo" title="Nothing climbing yet" text={`When a card you own goes up ${settings.watchPct}% or more, it lands here and your phone gets a ping.`} />}
      ListFooterComponent={
        alerts.length ? (
          <Pressable onPress={clear} style={{ padding: 14 }}>
            <Txt v="label" style={{ textAlign: 'center' }}>
              CLEAR LIST
            </Txt>
          </Pressable>
        ) : undefined
      }
      renderItem={({ item }) => {
        const pct = Math.round((item.to / item.from - 1) * 100);
        return (
          <Panel edge={item.seen ? undefined : t.good} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Rune name="sowilo" size={20} color={t.good} />
            <View style={{ flex: 1 }}>
              <Txt v="bodyBold" numberOfLines={1}>
                {item.name}
                {item.foil ? ' (foil)' : ''}
              </Txt>
              <Txt v="small">
                {item.setCode} · {money(item.from)} → {money(item.to)} · {ago(item.at)}
              </Txt>
            </View>
            <Txt v="num" color={t.good} style={{ fontSize: 17 }}>
              +{pct}%
            </Txt>
          </Panel>
        );
      }}
    />
  );
}
