import React, { useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { useStore } from '../store';
import { SOURCES, SourceId, SYMBOL } from '../services/priceSources';
import { refreshFromFeed } from '../services/priceFeed';
import { alpha, useTheme } from '../theme';
import { Btn, Input, Panel, Txt } from './ui';

/** "Prices from": pick the site every price in the app is quoted from. */
export default function PricePicker({ onToast }: { onToast: (m: string) => void }) {
  const t = useTheme();
  const settings = useStore((s) => s.settings);
  const setSource = useStore((s) => s.setPriceSource);
  const setSettings = useStore((s) => s.setSettings);
  const [url, setUrl] = useState(settings.priceFeedUrl);
  const [busy, setBusy] = useState(false);
  const hasFeed = !!settings.priceFeedUrl.trim();

  const choose = async (id: SourceId) => {
    setSource(id);
    const src = SOURCES.find((s) => s.id === id);
    if (src?.feed === 'feed') {
      setBusy(true);
      const n = await refreshFromFeed();
      setBusy(false);
      onToast(n ? `Repriced ${n} cards from ${src.name}` : `${src.name} had no prices for your cards yet`);
    } else onToast(`Prices now from ${id === 'auto' ? 'Auto' : src?.name}`);
  };

  const Row = ({ id, name, site, kind, cur, locked }: { id: SourceId; name: string; site: string; kind: string; cur: string; locked?: boolean }) => {
    const on = settings.priceSource === id;
    return (
      <Pressable disabled={locked} onPress={() => choose(id)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9, opacity: locked ? 0.45 : 1 }}>
        <View style={{ width: 14, height: 14, borderWidth: 1.5, borderColor: on ? t.accent : t.dim, transform: [{ rotate: '45deg' }], alignItems: 'center', justifyContent: 'center' }}>
          {on ? <View style={{ width: 6, height: 6, backgroundColor: t.accent }} /> : null}
        </View>
        <View style={{ flex: 1 }}>
          <Txt v="bodyBold" color={on ? t.ink : t.faded}>
            {name}
          </Txt>
          <Txt v="small">
            {kind} · {site}
          </Txt>
        </View>
        <View style={{ borderWidth: 1, borderColor: alpha(t.accent, 0.5), borderRadius: 2, paddingHorizontal: 5, paddingVertical: 1 }}>
          <Txt v="label" style={{ fontSize: 9 }} color={t.accent}>
            {cur}
          </Txt>
        </View>
      </Pressable>
    );
  };

  return (
    <Panel>
      <Row id="auto" name="Auto" site="TCGplayer first" kind="The price most people quote. Falls back to another US site if TCGplayer has none" cur="USD" />
      <View style={{ height: 1, backgroundColor: t.line, marginVertical: 4 }} />
      <Txt v="label" style={{ marginTop: 6 }}>
        BUILT IN · FREE
      </Txt>
      {SOURCES.filter((s) => s.feed === 'scryfall').map((s) => (
        <Row key={s.id} id={s.id} name={s.name} site={s.site} kind={s.kind} cur={s.currency === 'TIX' ? 'TIX' : `${s.currency} ${SYMBOL[s.currency]}`} />
      ))}
      <Txt v="label" style={{ marginTop: 10 }}>
        WITH YOUR PRICE FEED {hasFeed ? '' : '· SET UP BELOW'}
      </Txt>
      {SOURCES.filter((s) => s.feed === 'feed').map((s) => (
        <Row key={s.id} id={s.id} name={s.name} site={s.site} kind={s.kind} cur={s.currency} locked={!hasFeed} />
      ))}
      {busy ? <ActivityIndicator color={t.accent} style={{ marginVertical: 8 }} /> : null}
      <Txt v="small" style={{ marginTop: 10, marginBottom: 8, lineHeight: 17 }}>
        Card Kingdom, Cardsphere and Mana Pool come from MTGJSON's free daily file. It's too big for a phone, so a free GitHub job (see the README) cuts it into small pieces you host on GitHub Pages. Paste that address here.
      </Txt>
      <Input placeholder="https://you.github.io/tcgscanfaox/" value={url} onChangeText={setUrl} autoCapitalize="none" autoCorrect={false} />
      <Btn
        title="Save feed"
        kind="ghost"
        onPress={async () => {
          const u = url.trim();
          setSettings({ priceFeedUrl: u });
          if (!u) return onToast('Feed removed');
          try {
            const r = await fetch(`${u.replace(/\/$/, '')}/meta.json`);
            const m = await r.json();
            onToast(`Feed OK · ${m.cards} cards · updated ${new Date(m.updated).toLocaleDateString()}`);
          } catch {
            onToast("Saved, but couldn't read meta.json there yet");
          }
        }}
      />
    </Panel>
  );
}
