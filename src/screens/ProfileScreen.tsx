import { GAMES } from '../games/types';
import { scanLogCSV, shareText } from '../services/exporter';
import { LANG_NAME } from '../scan/details';
import { DEFAULT_LANG_FACTORS } from '../services/language';
import { ADS_ENABLED } from '../config/ads';
import { APP_VERSION } from '../services/updates';
import { PRO_FOR_SALE } from '../config/pro';
import React, { useRef, useState } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useStore, levelInfo, FREE_SCANS } from '../store';
import { ConfettiKind } from '../types';
import { alpha, money, THEME_ORDER, THEMES, useTheme } from '../theme';
import CardArt from '../components/CardArt';
import Confetti, { CONFETTI_INFO } from '../components/Confetti';
import Orb from '../components/Orb';
import { Btn, Chip, Input, Panel, ScreenHeader, Txt } from '../components/ui';
import { confirmDo } from './CollectionsScreen';
import { RANKS } from './ScanScreen';
import PricePicker from '../components/PricePicker';
import BestHits from '../components/BestHits';
import { play, Sfx } from '../services/sfx';
import { showAdPrivacyOptions, useAds } from '../services/ads';
import { activeSource, currencyOf } from '../services/priceSources';

const KINDS: ConfettiKind[] = ['mana', 'runes', 'hoard', 'sparks', 'starfall'];

export default function ProfileScreen() {
  const t = useTheme();
  const st = useStore();
  const { settings } = st;
  const lvl = levelInfo(st.xp);
  const [endpoint, setEndpoint] = useState(settings.aiEndpoint);
  const [key, setKey] = useState(settings.geminiKey);
  const [preview, setPreview] = useState<{ kind: ConfettiKind; n: number } | null>(null);
  const cur = currencyOf(activeSource());
  // older saves only have the dollar total
  const found = st.lifetimeByCur[cur] ?? (cur === 'USD' ? st.lifetimeValue : 0);
  const adPrivacy = useAds((a) => a.privacyOptionsRequired);
  const rank = RANKS[Math.min(RANKS.length - 1, Math.floor((lvl.level - 1) / 3))];
  const [toast, setToast] = useState<string | null>(null);
  const toastA = useRef(new Animated.Value(0)).current;
  const taps = useRef(0);
  const showToast = (m: string) => {
    setToast(m);
    toastA.setValue(0);
    Animated.sequence([Animated.timing(toastA, { toValue: 1, duration: 200, useNativeDriver: true }), Animated.delay(2200), Animated.timing(toastA, { toValue: 0, duration: 300, useNativeDriver: true })]).start(() => setToast(null));
  };
  const toggle = (k: 'liveCamera' | 'haptics' | 'autoScan' | 'boostDrops' | 'showNzd' | 'foilReadout') => (v: boolean) => st.setSettings({ [k]: v });

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
        <ScreenHeader title="Profile" flavor="Your profile: rank, look, prices and settings." />
        <View style={{ paddingHorizontal: 14, gap: 12 }}>
          {/* rank */}
          <Panel>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ flex: 1 }}>
                <Txt v="label" color={t.value}>
                  LEVEL {lvl.level}
                </Txt>
                <Txt v="display" style={{ fontSize: 24, marginTop: 2 }}>
                  {rank}
                </Txt>
              </View>
              <Orb t={t} size={64} mini />
            </View>
            <View style={{ height: 4, backgroundColor: t.line, marginTop: 12 }}>
              <View style={{ height: 4, width: `${lvl.pct * 100}%`, backgroundColor: t.value }} />
            </View>
            <Txt v="small" style={{ marginTop: 6 }}>
              {lvl.into} of {lvl.need} XP to the next level
            </Txt>
            <View style={{ flexDirection: 'row', marginTop: 14, gap: 18 }}>
              <Fig k="Scanned" v={`${st.lifetimeScans}`} />
              <Fig k="Value found" v={money(found, found >= 100 ? 0 : 2)} c={t.value} />
              <Fig k="Decks" v={`${st.decks.length}`} />
            </View>
          </Panel>

          <BestHits />

          {/* prices */}
          <Txt v="label" style={{ marginTop: 8 }}>
            PRICES FROM
          </Txt>
          <PricePicker onToast={showToast} />

          {/* themes */}
          <Txt v="label" style={{ marginTop: 8 }}>
            THEME
          </Txt>
          {THEME_ORDER.map((id) => {
            const th = THEMES[id];
            const on = settings.theme === id;
            return (
              <Pressable key={id} onPress={() => st.setSettings({ theme: id })} style={[s.theme, { borderColor: on ? th.accent : t.line, backgroundColor: th.bg }]}>
                <LinearGradient colors={[th.bg2, th.bg]} style={StyleSheet.absoluteFill} />
                <View style={[s.swatchOrb, { borderColor: th.accent }]}>
                  <LinearGradient colors={[th.orb[0], th.orb[1], th.orb[2]]} start={{ x: 0.2, y: 0.1 }} end={{ x: 0.9, y: 1 }} style={{ flex: 1, borderRadius: 20 }} />
                </View>
                <View style={{ flex: 1 }}>
                  <Txt v="title" color={th.ink}>
                    {th.name}
                    {th.fx ? <Txt v="label" color={th.accent}>{'   ✦ ANIMATED'}</Txt> : null}
                  </Txt>
                  <Txt v="flavor" color={th.faded} style={{ fontSize: 13 }}>
                    {th.flavor}
                  </Txt>
                  <View style={{ flexDirection: 'row', gap: 4, marginTop: 6 }}>
                    {[th.accent, th.accent2, th.value, th.panelHi, th.ink].map((c, i) => (
                      <View key={i} style={{ width: 14, height: 6, backgroundColor: c }} />
                    ))}
                  </View>
                </View>
                {on ? (
                  <Txt v="label" color={th.accent}>
                    IN USE
                  </Txt>
                ) : null}
              </Pressable>
            );
          })}

          {/* confetti */}
          <Txt v="label" style={{ marginTop: 8 }}>
            DROP CELEBRATION
          </Txt>
          <Panel>
            <ConfRow label="Match the drop" blurb="Colour burst for rares, glyphs for epics, coins for legendaries, stars for jackpots." on={settings.confetti === 'auto'} onPick={() => st.setSettings({ confetti: 'auto' })} />
            {KINDS.map((k) => (
              <ConfRow
                key={k}
                label={CONFETTI_INFO[k].name}
                blurb={CONFETTI_INFO[k].blurb}
                on={settings.confetti === k}
                onPick={() => st.setSettings({ confetti: k })}
                onPreview={() => setPreview({ kind: k, n: Date.now() })}
              />
            ))}
          </Panel>

          {/* sound */}
          <Txt v="label" style={{ marginTop: 8 }}>
            SOUND
          </Txt>
          <Panel>
            <Row label="Sound effects" value={settings.sound} onChange={(v) => st.setSettings({ sound: v })} />
            <Row label="Clicks on tabs" value={settings.uiSounds} onChange={(v) => st.setSettings({ uiSounds: v })} />
            <View style={{ flexDirection: 'row', marginTop: 8, marginBottom: 12 }}>
              {[
                ['Quiet', 0.4],
                ['Normal', 0.8],
                ['Loud', 1],
              ].map(([l, v]) => (
                <Chip key={l as string} label={l as string} active={settings.soundVolume === v} onPress={() => st.setSettings({ soundVolume: v as number })} />
              ))}
            </View>
            <Txt v="small" style={{ marginBottom: 8 }}>
              Each drop has its own sound. Have a listen:
            </Txt>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {(
                [
                  ['Bulk', 'reveal'],
                  ['Rare', 'rare'],
                  ['Epic', 'epic'],
                  ['Legendary', 'legendary'],
                  ['Jackpot', 'jackpot'],
                ] as [string, Sfx][]
              ).map(([l, k]) => (
                <Pressable key={k} onPress={() => play(k)} style={{ borderWidth: 1, borderColor: alpha(t.accent, 0.6), borderRadius: 3, paddingHorizontal: 10, paddingVertical: 6 }}>
                  <Txt v="label" color={t.accent} style={{ fontSize: 9 }}>
                    ▶ {l.toUpperCase()}
                  </Txt>
                </Pressable>
              ))}
            </View>
            {!settings.sound ? (
              <Txt v="small" style={{ marginTop: 8 }} color={t.bad}>
                Sound is off, so the previews are muted too.
              </Txt>
            ) : null}
          </Panel>

          {/* plan */}
          <Txt v="label" style={{ marginTop: 8 }}>
            PLAN
          </Txt>
          <Panel edge={settings.premium ? t.value : undefined}>
            {settings.premium ? (
              <>
                <Txt v="title" color={t.value}>
                  TCGScanFaox Pro
                </Txt>
                <Txt v="flavor" style={{ marginTop: 2 }}>
                  No ads, no limits. Cheers for keeping the lights on.
                </Txt>
              </>
            ) : (
              <>
                <Txt v="title">Free</Txt>
                <Txt style={{ marginTop: 4, color: t.faded }}>
                  {ADS_ENABLED
                    ? `${FREE_SCANS} free scans, then you can watch a short video ad (up to 30 seconds) for 30 minutes of unlimited scanning. As often as you like.`
                    : 'Beta: unlimited scanning, no ads. Thanks for testing TCGScanFaox.'}
                </Txt>
                <Btn
                  title={PRO_FOR_SALE ? 'Go Pro · $2.99 a month' : 'Pro (no ads) · coming soon'}
                  kind="gold"
                  disabled={!PRO_FOR_SALE}
                  style={{ marginTop: 12 }}
                  onPress={() => st.setSettings({ premium: true })}
                />
                {adPrivacy ? <Btn title="Ad privacy choices" kind="ghost" style={{ marginTop: 10 }} onPress={showAdPrivacyOptions} /> : null}
              </>
            )}
          </Panel>

          {/* scanning */}
          <Txt v="label" style={{ marginTop: 8 }}>
            SCANNING
          </Txt>
          <Panel>
            <Row label="Haptics" value={settings.haptics} onChange={toggle('haptics')} />
            <Row label="Auto-scan (reads each card as you hold it up)" value={settings.autoScan} onChange={toggle('autoScan')} />
            <Row label="Show NZ dollars (converted daily from USD)" value={settings.showNzd} onChange={toggle('showNzd')} />
            <Row label="Foil readout (raw detector scores, for tuning)" value={settings.foilReadout} onChange={toggle('foilReadout')} />
            <Txt v="label" style={{ marginTop: 10, marginBottom: 6 }}>
              GAME
            </Txt>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {([{ id: 'auto', short: 'Auto-detect' }, ...GAMES] as { id: any; short: string; name?: string }[]).map((g) => {
                const on = (settings.gameMode ?? 'auto') === g.id;
                return (
                  <Pressable key={g.id} onPress={() => st.setSettings({ gameMode: g.id })} style={{ paddingVertical: 6, paddingHorizontal: 10, borderWidth: 1, borderRadius: 4, borderColor: on ? t.accent : t.line, backgroundColor: on ? alpha(t.accent, 0.12) : 'transparent' }}>
                    <Txt v="small" color={on ? t.ink : t.faded}>
                      {g.name ?? g.short}
                    </Txt>
                  </Pressable>
                );
              })}
            </View>
          </Panel>

          {/* scan log: real-world accuracy */}
          <Txt v="label" style={{ marginTop: 8 }}>
            SCAN LOG
          </Txt>
          <Panel>
            <Txt v="small" style={{ marginBottom: 8 }}>
              {(() => {
                const log = st.scanLog;
                if (!log.length) return 'Every scan is logged here with what the scanner picked and whether you fixed it. Scan some cards to see how accurate it is.';
                const fixed = log.filter((e) => e.correctedTo || e.correctedLang).length;
                const checks = log.filter((e) => e.needsCheck).length;
                const ms = log.map((e) => e.ms ?? 0).filter(Boolean).sort((a, b) => a - b);
                const p50 = ms.length ? ms[ms.length >> 1] : 0;
                return `${log.length} scans · ${(100 - (100 * fixed) / log.length).toFixed(0)}% kept as scanned · ${checks} flagged to check · typical ${(p50 / 1000).toFixed(1)} s to recognise`;
              })()}
            </Txt>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Pressable onPress={() => shareText('TCGScanFaox scan log', scanLogCSV(st.scanLog))} style={{ paddingVertical: 8, paddingHorizontal: 12, borderWidth: 1, borderRadius: 4, borderColor: t.accent }}>
                <Txt v="bodyBold" color={t.accent}>Export CSV</Txt>
              </Pressable>
              <Pressable onPress={() => st.clearScanLog()} style={{ paddingVertical: 8, paddingHorizontal: 12, borderWidth: 1, borderRadius: 4, borderColor: t.line }}>
                <Txt v="bodyBold" color={t.faded}>Clear</Txt>
              </Pressable>
            </View>
          </Panel>

          {/* language prices */}
          <Txt v="label" style={{ marginTop: 8 }}>
            LANGUAGE PRICES
          </Txt>
          <Panel>
            <Txt v="small" style={{ marginBottom: 8 }}>
              Used when a card in another language has no price of its own: English price × this. Shown as "est." on the card.
            </Txt>
            {(['de', 'fr', 'it', 'es', 'pt', 'ja', 'ko', 'zhs', 'zht', 'ru'] as const).map((l) => {
              const v = settings.langFactors?.[l] ?? DEFAULT_LANG_FACTORS[l];
              const set = (n: number) => st.setSettings({ langFactors: { ...(settings.langFactors ?? {}), [l]: Math.max(0.1, Math.min(3, Math.round(n * 100) / 100)) } });
              return (
                <View key={l} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 4 }}>
                  <Txt style={{ flex: 1 }}>{LANG_NAME[l]}</Txt>
                  <Pressable onPress={() => set(v - 0.05)} hitSlop={8} style={{ paddingHorizontal: 12, paddingVertical: 2 }}>
                    <Txt v="bodyBold" color={t.accent}>−</Txt>
                  </Pressable>
                  <Txt v="num" style={{ fontSize: 15, minWidth: 52, textAlign: 'center' }}>×{v.toFixed(2)}</Txt>
                  <Pressable onPress={() => set(v + 0.05)} hitSlop={8} style={{ paddingHorizontal: 12, paddingVertical: 2 }}>
                    <Txt v="bodyBold" color={t.accent}>+</Txt>
                  </Pressable>
                </View>
              );
            })}
          </Panel>

          {/* oracle */}
          <Txt v="label" style={{ marginTop: 8 }}>
            THE ORACLE (AI)
          </Txt>
          <Panel>
            <Txt style={{ color: t.faded, marginBottom: 10 }}>
              Quick test: grab a free key at aistudio.google.com and paste it here. It stays on this phone, so don't ship it in a public build.
            </Txt>
            <Input label="Gemini key" placeholder="AIza…" value={key} onChangeText={setKey} autoCapitalize="none" autoCorrect={false} secureTextEntry />
            <Txt style={{ color: t.faded, marginBottom: 10 }}>For release, deploy server/worker.js (free Cloudflare plan) and use its URL instead. The key then stays on the server.</Txt>
            <Input label="AI server URL" placeholder="https://tcgscanfaox-ai.you.workers.dev" value={endpoint} onChangeText={setEndpoint} autoCapitalize="none" autoCorrect={false} />
            <Btn title="Save" kind="ghost" onPress={() => st.setSettings({ aiEndpoint: endpoint.trim(), geminiKey: key.trim() })} />
          </Panel>

          <Btn title="Show the welcome tour again" kind="ghost" style={{ marginTop: 8 }} onPress={() => st.setSettings({ seenTour: false })} />
          <Pressable onPress={() => confirmDo('Wipe all collections, decks and stats?', () => st.resetAll(), 'Wipe')}>
            <Txt v="label" color={t.bad} style={{ textAlign: 'center', padding: 14 }}>
              WIPE ALL DATA
            </Txt>
          </Pressable>
          <Pressable
            onPress={() => {
              taps.current += 1;
              if (taps.current >= 7) {
                taps.current = 0;
                const on = !settings.devTestAds;
                st.setSettings({ devTestAds: on });
                showToast(on ? 'Developer mode: this phone shows test ads' : 'Developer mode off: real ads');
              }
            }}
          >
            <Txt v="small" style={{ textAlign: 'center', paddingBottom: 6 }}>
              TCGScanFaox {APP_VERSION}
              {settings.devTestAds ? ' · test ads on this phone' : ''}
            </Txt>
          </Pressable>
          <Txt v="small" style={{ textAlign: 'center', lineHeight: 16, paddingHorizontal: 10 }}>
            Card data from Scryfall, TCGdex, OPTCG API and Riftcodex; prices from TCGplayer via Scryfall and TCGCSV. Magic: The Gathering © Wizards of the Coast; Pokémon © Nintendo / Creatures / GAME FREAK; One Piece Card Game © Bandai, Eiichiro Oda; Riftbound © Riot Games. TCGScanFaox by FaoxTCG Limited is unofficial and not affiliated with any of them.
          </Txt>
        </View>
      </ScrollView>
      {toast && (
        <Animated.View pointerEvents="none" style={{ position: 'absolute', alignSelf: 'center', bottom: 24, opacity: toastA, backgroundColor: t.panel, borderColor: t.accent, borderWidth: 1, borderRadius: 4, paddingHorizontal: 14, paddingVertical: 9, maxWidth: '90%' }}>
          <Txt v="bodyBold">{toast}</Txt>
        </Animated.View>
      )}
      {preview && <Confetti key={preview.n} kind={preview.kind} t={t} onDone={() => setPreview(null)} />}
    </View>
  );
}

function Fig({ k, v, c }: { k: string; v: string; c?: string }) {
  return (
    <View>
      <Txt v="num" color={c}>
        {v}
      </Txt>
      <Txt v="label" style={{ fontSize: 9 }}>
        {k.toUpperCase()}
      </Txt>
    </View>
  );
}

function ConfRow({ label, blurb, on, onPick, onPreview }: { label: string; blurb: string; on: boolean; onPick: () => void; onPreview?: () => void }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPick} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 9, gap: 12 }}>
      <View style={{ width: 14, height: 14, borderWidth: 1.5, borderColor: on ? t.accent : t.dim, transform: [{ rotate: '45deg' }], alignItems: 'center', justifyContent: 'center' }}>
        {on ? <View style={{ width: 6, height: 6, backgroundColor: t.accent }} /> : null}
      </View>
      <View style={{ flex: 1 }}>
        <Txt v="bodyBold" color={on ? t.ink : t.faded}>
          {label}
        </Txt>
        <Txt v="small">{blurb}</Txt>
      </View>
      {onPreview ? (
        <Pressable onPress={onPreview} hitSlop={8} style={{ borderWidth: 1, borderColor: alpha(t.accent, 0.6), paddingHorizontal: 8, paddingVertical: 4, borderRadius: 3 }}>
          <Txt v="label" color={t.accent} style={{ fontSize: 9 }}>
            TRY
          </Txt>
        </Pressable>
      ) : null}
    </Pressable>
  );
}

function Row({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6 }}>
      <Txt style={{ flex: 1 }}>{label}</Txt>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: t.accent, false: t.line }} thumbColor={t.ink} />
    </View>
  );
}

const s = StyleSheet.create({
  theme: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 6, borderWidth: 1, overflow: 'hidden' },
  swatchOrb: { width: 42, height: 42, borderRadius: 21, borderWidth: 1.5, padding: 2 },
});
