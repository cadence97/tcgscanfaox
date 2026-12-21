import { ADS_ENABLED } from '../config/ads';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Dimensions, Easing, FlatList, Platform, Pressable, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { CardOutline, SCAN_BLUE } from '../components/CardOutline';
import { rectQuad } from '../scan/layout';
import { useStore, costPerCard, FREE_SCANS, levelInfo } from '../store';
import { scanner, tierFor, TIER_META } from '../services/scanner';
import { buzz } from '../services/haptics';
import { dropSound, play } from '../services/sfx';
import { DropTier, ScannedCard } from '../types';
import { alpha, money, RARITY_COLOR, useTheme } from '../theme';
import CardArt from '../components/CardArt';
import Confetti, { AUTO_CONFETTI } from '../components/Confetti';
import DropBanner from '../components/DropBanner';
import RewardGate from '../components/RewardGate';
import { NO_FILL_GRACE_SCANS } from '../config/ads';
import SaveSheet from '../components/SaveSheet';
import AmendSheet from '../components/AmendSheet';
import Orb from '../components/Orb';
import MagicCircle from '../components/MagicCircle';
import { useAutoScanner } from '../scan/useAutoScanner';
import { ocrAvailable, pickPictureSize } from '../scan/capture';
import RollingNumber from '../components/RollingNumber';
import FloatUp from '../components/FloatUp';
import RarityBurst from '../components/RarityBurst';
import { activeSource, SOURCE } from '../services/priceSources';
import QuestSheet from '../components/QuestSheet';
import { dayKey, questsFor } from '../services/quests';
import { Corner, Rune, Sparkle } from '../components/Runes';
import { Btn, Input, Panel, Sheet, Txt } from '../components/ui';
import { langName } from '../services/langs';
import { GAMES } from '../games/types';
import { LANG_NAME, Lang } from '../scan/details';
import { cardTags } from '../vision/tags';

const { width: SW } = Dimensions.get('window');
const MAX_CARD_W = Math.min(SW * 0.42, 210);
export const RANKS = ['Bulk Digger', 'Box Cracker', 'Binder Keeper', 'Trade Shark', 'Vault Warden', 'Archmage of Bulk'];

export default function ScanScreen({ goPro, active }: { goPro: () => void; active: boolean }) {
  const t = useTheme();
  const st = useStore();
  const { settings, session } = st;
  const [scanning, setScanning] = useState(false);
  const [lastUid, setLastUid] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ tier: DropTier; card: ScannedCard; key: string } | null>(null);
  const [adOpen, setAdOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [amend, setAmend] = useState<ScannedCard | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [questOpen, setQuestOpen] = useState(false);
  const [pileOpen, setPileOpen] = useState(false);
  const [pops, setPops] = useState<{ id: string; text: string; color: string; big: boolean }[]>([]);
  const [, tick] = useState(0);
  const [perm, requestPerm] = useCameraPermissions();
  const [finderH, setFinderH] = useState(0);
  const [finderW, setFinderW] = useState(0);
  const reveal = useRef(new Animated.Value(0)).current;
  // the guide frame: a big card shape a little above the middle (the controls sit at the bottom)
  const CARD_W = finderH ? Math.max(120, Math.min(finderW * 0.72, (finderH * 0.6) / 1.4)) : MAX_CARD_W;

  const last = session.find((c) => c.uid === lastUid) ?? null;
  const beam = useRef(new Animated.Value(0)).current;
  const cardIn = useRef(new Animated.Value(1)).current;
  const toastA = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const iv = setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(iv);
  }, []);

  useEffect(() => {
    if (settings.liveCamera && Platform.OS !== 'web' && perm && !perm.granted && perm.canAskAgain) requestPerm();
  }, [settings.liveCamera, perm?.granted]);

  // ---- the ledger ----
  const cpc = costPerCard(settings);
  const value = session.reduce((s, c) => s + (c.priceUsd ?? 0), 0);
  const cost = session.length * cpc;
  const net = value - cost;
  const roi = cost > 0 ? (net / cost) * 100 : 0;
  const drops = session.filter((c) => (c.priceUsd ?? 0) >= settings.dropThreshold).length;
  const lvl = levelInfo(st.xp);

  // ---- quests ----
  const today = dayKey();
  const quests = questsFor(today);
  const counts = st.daily.day === today ? st.daily.counts : null;
  const claimed = st.daily.day === today ? st.daily.claimed : [];
  const ready = quests.filter((q) => counts && counts[q.stat] >= q.goal && !claimed.includes(q.id));
  const doneCount = quests.filter((q) => claimed.includes(q.id)).length;
  const streakLit = st.streak.lastDay === today;
  const readyRef = useRef<string[]>([]);
  useEffect(() => {
    const fresh = ready.find((q) => !readyRef.current.includes(q.id));
    readyRef.current = ready.map((q) => q.id);
    if (fresh) showToast(`Quest ready: ${fresh.title}. Tap quests to claim.`);
  }, [ready.map((q) => q.id).join()]);

  // ---- mana (scan allowance) ----
  const unlimitedLeft = st.unlimitedUntil - Date.now();
  let mana = { text: `${Math.max(0, FREE_SCANS - st.freeUsed)} scans left`, color: t.accent };
  if (!ADS_ENABLED) mana = { text: 'Beta · unlimited', color: t.good };
  else if (settings.premium) mana = { text: 'Pro · no limits', color: t.value };
  else if (unlimitedLeft > 0) {
    const m = Math.floor(unlimitedLeft / 60000);
    const s = Math.floor((unlimitedLeft % 60000) / 1000);
    mana = { text: `Unlimited ${m}:${s.toString().padStart(2, '0')}`, color: t.good };
  } else if (st.freeUsed >= FREE_SCANS) mana = { text: 'Out of scans', color: t.bad };

  const showToast = (msg: string) => {
    setToast(msg);
    toastA.setValue(0);
    Animated.sequence([
      Animated.timing(toastA, { toValue: 1, duration: 220, useNativeDriver: true }),
      Animated.delay(2000),
      Animated.timing(toastA, { toValue: 0, duration: 300, useNativeDriver: true }),
    ]).start(() => setToast(null));
  };

  // ---- real scanning (camera + on-device OCR) ----
  const camRef = useRef<CameraView>(null);
  const [camReady, setCamReady] = useState(false);
  const [picSize, setPicSize] = useState<string | undefined>(undefined);
  const cameraMode = Platform.OS !== 'web' && ocrAvailable && !!perm?.granted;
  const onCamReady = useCallback(async () => {
    setCamReady(true);
    try {
      const size = pickPictureSize(await camRef.current?.getAvailablePictureSizesAsync());
      if (size) setPicSize(size);
    } catch {}
  }, []);
  const cardRect = { x: (finderW - CARD_W) / 2, y: Math.max(70, (finderH - CARD_W * 1.4) / 2 - 30), w: CARD_W, h: CARD_W * 1.4 };

  /** A card was identified (or demo-scanned): add it and celebrate. Returns false if out of scans. */
  const commit = useCallback((card: ScannedCard, manual: boolean) => {
    if (useStore.getState().needsAd()) {
      setAdOpen(true);
      return false;
    }
    const s = useStore.getState().settings;
    setDrop(null);
    const tier = tierFor(card.priceUsd, s.dropThreshold);
    useStore.getState().addScan(card, TIER_META[tier].xp);
    setLastUid(card.uid);
    reveal.setValue(0.45);
    Animated.timing(reveal, { toValue: 0, duration: 380, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
    cardIn.setValue(0);
    Animated.spring(cardIn, { toValue: 1, friction: 7, tension: 80, useNativeDriver: true }).start();
    buzz(tier);
    play(dropSound(tier));
    if (tier !== 'bulk') setDrop({ tier, card, key: card.uid });
    const val = card.priceUsd ?? 0;
    setPops((p) => [...p.slice(-3), { id: card.uid, text: `+${money(val)}`, color: tier === 'bulk' ? t.faded : TIER_META[tier].color, big: tier !== 'bulk' }]);
    return true;
  }, []);

  const foilReadout = useStore((s) => s.settings.foilReadout);
  const engine = useAutoScanner({
    cam: camRef,
    finder: { w: finderW, h: finderH },
    card: cardRect,
    enabled: cameraMode && camReady && active && settings.autoScan && !adOpen && !saveOpen && !amend && !bulkOpen && !questOpen && !pileOpen,
    onCard: (c) => commit(c, false),
    // a later, better reading of a card already added: printing, language, promo, foil
    onRefine: (uid, better) => {
      const cur = useStore.getState().session.find((x) => x.uid === uid);
      if (!cur) return;
      const keepFinish = cur.finishLocked ? { foil: cur.foil, finish: cur.finish, finishLocked: true } : {};
      useStore.getState().refineScan(uid, { ...better, condition: cur.condition, ...keepFinish });
      if (cur.id !== better.id) showToast(`Printing: ${better.setName}${better.variant ? ` · ${better.variant}` : ''}`);
      else if ((cur.lang ?? 'en') !== (better.lang ?? 'en')) showToast(`Language: ${LANG_NAME[(better.lang ?? 'en') as Lang] ?? better.lang}`);
      else if (!cur.finishLocked && cur.foil !== better.foil) showToast(better.foil ? 'Foil detected' : 'Not foil');
    },
  });

  // a soft tick when the card locks in
  const prevPhase = useRef(engine.phase);
  useEffect(() => {
    if (engine.phase === 'locked' && prevPhase.current === 'found') {
      buzz('tap');
      play('tap', { ui: true });
    }
    prevPhase.current = engine.phase;
  }, [engine.phase]);

  // ---- the orb: Auto on / off (long-press: read this one right now) ----
  const forceScan = useCallback(async () => {
    if (scanning || !cameraMode) return;
    setScanning(true);
    buzz('tap');
    play('scan');
    const got = await engine.scanNow();
    setScanning(false);
    if (!got) showToast("Couldn't read that one. Hold it flat inside the frame.");
  }, [scanning, cameraMode]);

  const orbTap = useCallback(async () => {
    if (cameraMode) {
      const on = !useStore.getState().settings.autoScan;
      st.setSettings({ autoScan: on });
      buzz('tap');
      play(on ? 'scan' : 'tap', { ui: !on });
      showToast(on ? 'Auto-scan on: hold up a card' : 'Auto-scan paused');
      return;
    }
    if (Platform.OS !== 'web' && perm && !perm.granted) {
      requestPerm();
      return;
    }
    // no camera here (browser preview): demo cards so the rest of the app can be tried
    if (scanning) return;
    setScanning(true);
    play('scan');
    const [card] = await Promise.all([scanner.scan({ boostDrops: true }), new Promise((r) => setTimeout(r, 720))]);
    setScanning(false);
    commit(card, true);
  }, [scanning, cameraMode, perm?.granted]);

  const lastTier = last ? tierFor(last.priceUsd, settings.dropThreshold) : 'bulk';
  const showCamera = active && Platform.OS !== 'web' && perm?.granted;
  useEffect(() => {
    if (!showCamera) setCamReady(false);
  }, [showCamera]);
  const confettiKind = drop ? (settings.confetti === 'auto' ? AUTO_CONFETTI[drop.tier] : settings.confetti) : 'mana';

  const ph = scanning ? 'reading' : engine.phase;
  const done = ph === 'matched' || ph === 'hold';
  const progress = scanning ? 0.8 : engine.progress;
  // the outline: the card's real edges, or the guide frame while a read is under way without them
  const outlineQuad = engine.quad ?? (ph === 'reading' || done ? rectQuad(cardRect) : null);
  const frameColor = ph === 'unsure' ? t.value : ph === 'searching' || ph === 'off' ? alpha('#FFFFFF', 0.7) : SCAN_BLUE;
  const status =
    !cameraMode
      ? Platform.OS === 'web'
        ? 'Browser preview: tap the scan button for demo cards'
        : perm && !perm.granted
        ? 'Tap the scan button to allow the camera'
        : 'Starting the camera…'
      : engine.hint === 'closer'
      ? 'Move closer so the card fills the frame'
      : engine.hint === 'glare'
      ? 'Glare on the card: tilt it away from the light'
      : engine.hint === 'dark'
      ? 'Too dark: a bit more light please'
      : engine.hint === 'tilt' && (ph === 'hold' || ph === 'matched')
      ? 'Tilt it a little so I can check the foil'
      : engine.hint === 'tilt'
      ? 'Tilt it a little so I can check the foil'
      : ph === 'found'
      ? 'Card found…'
      : ph === 'locked'
      ? engine.hint === 'steady' ? 'Locked. Focusing…' : 'Locked in…'
      : ph === 'reading'
      ? 'Reading…'
      : ph === 'matched'
      ? 'Got it. Next card!'
      : ph === 'hold'
      ? 'Swap in the next card'
      : ph === 'unsure'
      ? "Can't make it out. Hold it flat, fill the frame"
      : ph === 'off'
      ? 'Auto-scan is paused. Tap the scan button'
      : 'Hold a card up to the camera';

  return (
    <View
      style={{ flex: 1, backgroundColor: '#000' }}
      onLayout={(e) => {
        setFinderH(e.nativeEvent.layout.height);
        setFinderW(e.nativeEvent.layout.width);
      }}
    >
      {/* the whole screen is the scrying window */}
      {showCamera ? (
        <CameraView ref={camRef} style={StyleSheet.absoluteFill} facing="back" pictureSize={picSize} onCameraReady={onCamReady} animateShutter={false} mute autofocus="on" />
      ) : (
        <LinearGradient colors={[alpha(t.orb[2], 0.9), t.bg, alpha(t.orb[2], 0.6)]} style={StyleSheet.absoluteFill} />
      )}
      {/* soft vignette top and bottom so the controls read over any background */}
      <LinearGradient pointerEvents="none" colors={['#000000B3', 'transparent']} style={[s.fadeTop]} />
      <LinearGradient pointerEvents="none" colors={['transparent', '#000000CC']} style={[s.fadeBottom]} />

      {/* guide corners: where to hold the card */}
      {finderH && !engine.quad ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: cardRect.x - 15, top: cardRect.y - 15, width: cardRect.w + 30, height: cardRect.h + 30 }}>
          {[0, 90, 180, 270].map((r) => (
            <View key={r} style={[s.corner, r === 0 && { top: 0, left: 0 }, r === 90 && { top: 0, right: 0 }, r === 180 && { bottom: 0, right: 0 }, r === 270 && { bottom: 0, left: 0 }, { transform: [{ rotate: `${r}deg` }] }]}>
              <Corner color={frameColor} />
            </View>
          ))}
          {!cameraMode && last && !scanning ? (
            <View style={{ position: 'absolute', left: 15, top: 15 }}>
              <CardArt card={last} width={cardRect.w} zoomable glow={lastTier !== 'bulk' ? TIER_META[lastTier].color : undefined} />
            </View>
          ) : null}
        </View>
      ) : null}

      {/* the outline hugging the card, filling up as the read gets closer */}
      {cameraMode && outlineQuad ? <CardOutline quad={outlineQuad} progress={progress} done={done} label={done ? last?.name ?? engine.seenName : engine.seenName} /> : null}
      {last && !scanning && lastTier !== 'bulk' && done ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: cardRect.x + cardRect.w / 2 - cardRect.w * 1.1, top: cardRect.y + cardRect.h / 2 - cardRect.w * 1.1 }}>
          <RarityBurst key={'rb' + last.uid} color={TIER_META[lastTier].color} size={cardRect.w * 2.2} strength={lastTier === 'jackpot' ? 2 : 1} />
        </View>
      ) : null}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: SCAN_BLUE, opacity: reveal }]} />

      {/* top strip: level · pile value · quests */}
      <View style={s.topBar}>
        <Pressable onPress={() => setBulkOpen(true)} style={[s.chip, { borderColor: alpha(t.accent, 0.5) }]}>
          <Txt v="label" color={t.value}>
            LV {lvl.level}
          </Txt>
          <RollingNumber v="bodyBold" value={net} format={(n) => `${n >= 0 ? '+' : ''}${money(n)}`} color={net >= 0 ? t.good : t.bad} style={{ fontSize: 14 }} />
          <Txt v="small" color="#ddd">
            {session.length} {session.length === 1 ? 'card' : 'cards'}
            {cost > 0 ? ` · ${roi >= 0 ? '+' : ''}${roi.toFixed(0)}%` : ''}
          </Txt>
        </Pressable>
        <View style={{ flex: 1 }} />
        {ADS_ENABLED ? (
          <View style={[s.chip, { borderColor: alpha(mana.color, 0.6) }]}>
            <Txt v="bodyBold" color={mana.color} style={{ fontSize: 12 }}>
              {mana.text}
            </Txt>
          </View>
        ) : null}
        <Pressable onPress={() => setQuestOpen(true)} style={[s.chip, { borderColor: ready.length ? t.value : alpha('#FFFFFF', 0.25) }]}>
          <Rune name="kenaz" size={14} color={streakLit ? t.accent : '#aaa'} glow={streakLit ? t.accent : undefined} />
          <Txt v="label" color={ready.length ? t.value : '#ddd'}>
            {ready.length ? `${ready.length} TO CLAIM` : `${st.streak.count || 0}🔥 ${doneCount}/3`}
          </Txt>
        </Pressable>
      </View>
      <View pointerEvents="none" style={s.statusWrap}>
        <View style={[s.statusPill, { borderColor: alpha(frameColor, 0.7) }]}>
          <View style={[s.statusDot, { backgroundColor: frameColor }]} />
          <Txt v="bodyBold" style={{ fontSize: 12 }} color="#fff">
            {status}
          </Txt>
        </View>
        {cameraMode && (engine.game || engine.foilLabel) ? (
          <View style={[s.statusPill, { borderColor: alpha('#FFFFFF', 0.3), marginTop: 6 }]}>
            <Txt v="small" style={{ fontSize: 11 }} color="#fff">
              {[engine.game ? GAMES.find((g) => g.id === engine.game)?.name : null, engine.foilLabel].filter(Boolean).join('  ·  ')}
              {foilReadout && engine.foil ? `   art ${engine.foil.art} rest ${engine.foil.rest} glare ${engine.foil.glare} (${engine.foil.frames}f)` : ''}
            </Txt>
          </View>
        ) : null}
      </View>
      {pops.map((p) => (
        <FloatUp key={p.id} text={p.text} color={p.color} big={p.big} onDone={() => setPops((x) => x.filter((y) => y.id !== p.id))} />
      ))}

      {/* bottom: last card · the orb · the pile */}
      <View style={s.bottom}>
        <View style={s.side}>
          {last ? (
            <>
              <View>
                <CardArt card={last} width={52} zoomable glow={lastTier !== 'bulk' ? TIER_META[lastTier].color : SCAN_BLUE} />
                <Pressable onPress={() => setAmend(last)} hitSlop={10} style={[s.fixBadge, { backgroundColor: t.panel, borderColor: t.accent }]}>
                  <Txt v="bodyBold" color={t.accent} style={{ fontSize: 11 }}>
                    ⇄
                  </Txt>
                </Pressable>
              </View>
              <Txt v="bodyBold" numberOfLines={1} color="#fff" style={{ fontSize: 11, marginTop: 3, maxWidth: 92, textAlign: 'center' }}>
                {last.printedName ?? last.name}
              </Txt>
              <Txt v="small" numberOfLines={1} color={lastTier === 'bulk' ? '#ccc' : TIER_META[lastTier].color} style={{ fontSize: 11 }}>
                {last.setCode} · {last.priceUsd == null ? '—' : money(last.priceUsd)}
                {last.langFactor && last.langFactor !== 1 ? ' est.' : ''}
              </Txt>
              {/* the details it read: language, promo marks, finish */}
              {cardTags(last).length ? (
                <Txt v="small" numberOfLines={1} color="#ddd" style={{ fontSize: 10, maxWidth: 96, textAlign: 'center' }}>
                  {cardTags(last).join(' · ')}
                </Txt>
              ) : null}
              {last.needsCheck && last.alternatives?.length ? (
                <Pressable onPress={() => setAmend(last)} hitSlop={8} style={{ marginTop: 3, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 3, backgroundColor: t.accent }}>
                  <Txt v="bodyBold" color="#000" style={{ fontSize: 10 }}>
                    {`Check · ${last.alternatives.length + 1} close`}
                  </Txt>
                </Pressable>
              ) : null}
            </>
          ) : (
            <Txt v="small" color="#bbb" style={{ textAlign: 'center', fontSize: 11 }}>
              Your last card shows here
            </Txt>
          )}
        </View>
        <View style={{ alignItems: 'center' }}>
          <Orb t={t} size={104} casting={scanning || (settings.autoScan && cameraMode && (ph === 'found' || ph === 'locked' || ph === 'reading'))} onPress={orbTap} onLongPress={forceScan} />
          <Txt v="label" color={settings.autoScan && cameraMode ? SCAN_BLUE : '#ccc'} style={{ fontSize: 9, marginTop: -6 }}>
            {!cameraMode ? 'TOUCH THE ORB' : settings.autoScan ? 'AUTO SCRY · ON' : 'AUTO SCRY · OFF'}
          </Txt>
        </View>
        <Pressable onPress={() => setPileOpen(true)} style={s.side}>
          <View style={[s.pileBtn, { borderColor: alpha(t.accent, 0.7) }]}>
            <Rune name="othala" size={20} color={t.accent} />
            <Txt v="num" color="#fff" style={{ fontSize: 16 }}>
              {session.length}
            </Txt>
          </View>
          <Txt v="label" color="#ddd" style={{ fontSize: 9, marginTop: 4 }}>
            PILE
          </Txt>
        </Pressable>
      </View>

      {/* overlays */}
      {drop && (
        <>
          <Confetti key={'c' + drop.key} kind={confettiKind} t={t} intensity={drop.tier === 'jackpot' ? 1.6 : drop.tier === 'legendary' ? 1.25 : 1} />
          <DropBanner key={'b' + drop.key} tier={drop.tier} card={drop.card} onDone={() => setDrop(null)} />
        </>
      )}
      {toast && (
        <Animated.View pointerEvents="none" style={[s.toast, { backgroundColor: t.panel, borderColor: t.accent, opacity: toastA, transform: [{ translateY: toastA.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }]}>
          <Txt v="bodyBold">{toast}</Txt>
        </Animated.View>
      )}

      <RewardGate
        visible={adOpen}
        onReward={() => {
          st.grantUnlimited();
          setAdOpen(false);
          play('mana');
          buzz('rare');
        }}
        onGrace={() => {
          st.grantGrace(NO_FILL_GRACE_SCANS);
          setAdOpen(false);
          showToast(`${NO_FILL_GRACE_SCANS} scans added`);
        }}
        onGoPro={() => {
          setAdOpen(false);
          goPro();
        }}
        onClose={() => setAdOpen(false)}
      />
      <QuestSheet visible={questOpen} onClose={() => setQuestOpen(false)} onClaimed={showToast} />
      <BulkSheet visible={bulkOpen} onClose={() => setBulkOpen(false)} />
      <PileSheet
        visible={pileOpen}
        onClose={() => setPileOpen(false)}
        onFix={(c) => {
          setPileOpen(false);
          setAmend(c);
        }}
        onFile={() => {
          setPileOpen(false);
          setSaveOpen(true);
        }}
        onCosts={() => {
          setPileOpen(false);
          setBulkOpen(true);
        }}
      />
      <SaveSheet
        visible={saveOpen}
        cards={session}
        onClose={() => setSaveOpen(false)}
        onSaved={(names) => {
          setSaveOpen(false);
          showToast(`${session.length} cards filed into ${names.join(', ')}`);
          st.clearSession();
          setLastUid(null);
        }}
      />
      <AmendSheet
        card={amend}
        onClose={() => setAmend(null)}
        onDiscard={() => {
          if (amend) st.removeScan(amend.uid);
          setAmend(null);
        }}
        onSave={(c) => {
          st.updateScan(c.uid, c);
          setAmend(null);
          showToast('Fixed. Ledger updated.');
        }}
      />
    </View>
  );
}

/** The pile so far: every card with its set, language and price, and a fix-printing icon. */
function PileSheet({ visible, onClose, onFix, onFile, onCosts }: { visible: boolean; onClose: () => void; onFix: (c: ScannedCard) => void; onFile: () => void; onCosts: () => void }) {
  const t = useTheme();
  const session = useStore((s) => s.session);
  const threshold = useStore((s) => s.settings.dropThreshold);
  const toggleFoil = useStore((s) => s.toggleFoil);
  const value = session.reduce((a, c) => a + (c.priceUsd ?? 0), 0);
  return (
    <Sheet visible={visible} onClose={onClose} title={`This pile · ${session.length} ${session.length === 1 ? 'card' : 'cards'} · ${money(value)}`}>
      {session.length ? (
        <FlatList
          style={{ maxHeight: Dimensions.get('window').height * 0.5 }}
          data={session}
          keyExtractor={(c) => c.uid}
          renderItem={({ item }) => {
            const tr = tierFor(item.priceUsd, threshold);
            return (
              <View style={[s.row, { borderColor: t.line }]}>
                <CardArt card={item} width={40} zoomable glow={tr !== 'bulk' ? TIER_META[tr].color : undefined} />
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <Txt v="bodyBold" numberOfLines={1}>
                    {item.printedName ?? item.name}
                  </Txt>
                  <Txt v="small" numberOfLines={1}>
                    {item.setCode} #{item.collectorNumber} · {item.setName}
                  </Txt>
                  <View style={{ flexDirection: 'row', gap: 6, marginTop: 3 }}>
                    <Pressable onPress={() => toggleFoil(item.uid)} style={[s.tag, { borderColor: item.foil ? t.accent : t.line }]}>
                      <Txt v="label" color={item.foil ? t.accent : t.faded} style={{ fontSize: 8 }}>
                        {item.foil ? 'FOIL' : 'NON-FOIL'}
                      </Txt>
                    </Pressable>
                    {item.lang && item.lang !== 'en' ? (
                      <View style={[s.tag, { borderColor: t.accent2 }]}>
                        <Txt v="label" color={t.accent2} style={{ fontSize: 8 }}>
                          {langName(item.lang).toUpperCase()}
                        </Txt>
                      </View>
                    ) : null}
                  </View>
                </View>
                <Txt v="bodyBold" color={tr !== 'bulk' ? TIER_META[tr].color : t.ink}>
                  {money(item.priceUsd)}
                </Txt>
                <Pressable onPress={() => onFix(item)} hitSlop={10} style={[s.fixBtn, { borderColor: t.accent }]}>
                  <Txt v="bodyBold" color={t.accent}>
                    ⇄
                  </Txt>
                </Pressable>
              </View>
            );
          }}
        />
      ) : (
        <Txt v="flavor">Nothing yet. Hold a card up to the camera.</Txt>
      )}
      <Txt v="small" style={{ marginTop: 8 }}>
        ⇄ changes the set or printing if the scan picked the wrong one.
      </Txt>
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
        <Btn title="Costs" kind="ghost" style={{ flex: 1 }} onPress={onCosts} />
        <Btn title="File into a collection" style={{ flex: 2 }} disabled={!session.length} onPress={onFile} />
      </View>
    </Sheet>
  );
}

function LedgerLine({ k, v, c }: { k: string; v: React.ReactNode; c?: string }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
      <Txt v="small" style={{ fontSize: 13 }} color={t.faded}>
        {k}
      </Txt>
      {typeof v === 'string' ? (
        <Txt v="bodyBold" color={c ?? t.ink}>
          {v}
        </Txt>
      ) : (
        v
      )}
    </View>
  );
}

function BulkSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const t = useTheme();
  const settings = useStore((s) => s.settings);
  const setSettings = useStore((s) => s.setSettings);
  const clearSession = useStore((s) => s.clearSession);
  const [paid, setPaid] = useState('');
  const [count, setCount] = useState('');
  const [thr, setThr] = useState('');
  useEffect(() => {
    if (visible) {
      setPaid(String(settings.bulkPaid));
      setCount(String(settings.bulkCount));
      setThr(String(settings.dropThreshold));
    }
  }, [visible]);
  const p = parseFloat(paid) || 0;
  const n = parseInt(count) || 0;
  const save = () => {
    setSettings({ bulkPaid: p, bulkCount: n, dropThreshold: parseFloat(thr) || 1 });
    onClose();
  };
  return (
    <Sheet visible={visible} onClose={onClose} title="What did the lot cost?">
      <Txt v="flavor" style={{ marginTop: -8, marginBottom: 14 }}>
        Enter what you paid and roughly how many cards were in it. Every scan gets charged its share.
      </Txt>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Input label="Paid ($)" keyboardType="decimal-pad" value={paid} onChangeText={setPaid} />
        </View>
        <View style={{ flex: 1 }}>
          <Input label="Cards in lot" keyboardType="number-pad" value={count} onChangeText={setCount} />
        </View>
      </View>
      <Txt v="bodyBold" color={t.value} style={{ marginBottom: 14 }}>
        That's {money(n ? p / n : 0, 3)} a card.
      </Txt>
      <Input label="Call it a drop when a card is worth ($)" keyboardType="decimal-pad" value={thr} onChangeText={setThr} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Btn
          title="New pile"
          kind="ghost"
          style={{ flex: 1 }}
          onPress={() => {
            clearSession();
            save();
          }}
        />
        <Btn title="Save" style={{ flex: 1 }} onPress={save} />
      </View>
    </Sheet>
  );
}

const s = StyleSheet.create({
  fadeTop: { position: 'absolute', top: 0, left: 0, right: 0, height: 120 },
  fadeBottom: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 190 },
  topBar: { position: 'absolute', top: 8, left: 10, right: 10, flexDirection: 'row', alignItems: 'center', gap: 6 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#000000A0', borderWidth: 1, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 5 },
  statusWrap: { position: 'absolute', top: 52, left: 0, right: 0, alignItems: 'center' },
  statusPill: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#000000A6', borderWidth: 1, borderRadius: 99, paddingHorizontal: 12, paddingVertical: 5 },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  corner: { position: 'absolute', width: 30, height: 30 },
  bottom: { position: 'absolute', bottom: 8, left: 0, right: 0, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-evenly' },
  side: { width: 96, alignItems: 'center', paddingBottom: 10 },
  fixBadge: { position: 'absolute', right: -8, top: -8, width: 22, height: 22, borderRadius: 11, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  pileBtn: { width: 56, height: 56, borderRadius: 28, borderWidth: 1.5, backgroundColor: '#000000A0', alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, gap: 6 },
  tag: { borderWidth: 1, borderRadius: 2, paddingHorizontal: 5, paddingVertical: 1 },
  fixBtn: { width: 30, height: 30, borderRadius: 15, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginLeft: 6 },
  toast: { position: 'absolute', alignSelf: 'center', top: 92, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 4, borderWidth: 1, maxWidth: '88%' },
});
