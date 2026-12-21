import { PRO_FOR_SALE } from '../config/pro';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Modal, StyleSheet, View } from 'react-native';
import { GMA } from '../services/gma';
import { useAds } from '../services/ads';
import { NO_FILL_GRACE_SCANS, REWARD_MINUTES, rewardedUnit } from '../config/ads';
import { useStore } from '../store';
import { useTheme } from '../theme';
import { Backdrop, Btn, Txt } from './ui';
import { Flourish } from './Runes';
import Orb from './Orb';

type Phase = 'offer' | 'watching' | 'rewarded' | 'skipped' | 'nofill';

interface Props {
  visible: boolean;
  onReward: () => void; // user finished the ad
  onGrace: () => void; // no ad available: small top-up
  onGoPro: () => void;
  onClose: () => void; // "not now"
}

/**
 * The mana well. AdMob rules: tell people exactly what they get, let them
 * choose ("Watch" or "Not now"), and only reward a finished ad.
 * Real AdMob ads where the build has them; a practice ad in Expo Go / web.
 */
export default function RewardGate(props: Props) {
  return GMA ? <RealGate {...props} /> : <PracticeGate {...props} />;
}

// ---------------------------------------------------------------- real ads
function RealGate(p: Props) {
  const premiumOrNotReady = !useAds((s) => s.ready);
  const devTestAds = useStore((st) => st.settings.devTestAds);
  const ad = GMA!.useRewardedAd({ adUnitId: rewardedUnit(devTestAds), autoLoad: !premiumOrNotReady });
  const [phase, setPhase] = useState<Phase>('offer');
  const [waited, setWaited] = useState(false);

  useEffect(() => {
    if (!p.visible) return;
    setPhase('offer');
    setWaited(false);
    if (ad.status === 'no-fill' || ad.status === 'error' || ad.status === 'closed') ad.retry();
    const t = setTimeout(() => setWaited(true), 9000);
    return () => clearTimeout(t);
  }, [p.visible]);

  // the ad finished (or was dismissed early)
  useEffect(() => {
    if (ad.status === 'closed' && phase === 'watching') {
      setPhase(ad.earnedReward ? 'rewarded' : 'skipped');
      ad.load(); // warm the next one
    }
  }, [ad.status]);

  const unavailable = premiumOrNotReady || ad.status === 'no-fill' || ad.status === 'error' || (waited && ad.status !== 'loaded');

  return (
    <Shell
      {...p}
      phase={phase}
      loading={ad.status === 'loading' || ad.status === 'idle'}
      unavailable={unavailable && phase === 'offer'}
      onWatch={() => {
        if (ad.status !== 'loaded') return;
        setPhase('watching');
        ad.show();
      }}
      onRetry={() => {
        setPhase('offer');
        if (ad.status !== 'loaded') ad.retry();
      }}
    />
  );
}

// ------------------------------------------------------------ practice ad
function PracticeGate(p: Props) {
  const [phase, setPhase] = useState<Phase>('offer');
  useEffect(() => {
    if (p.visible) setPhase('offer');
  }, [p.visible]);
  return <Shell {...p} phase={phase} practice onWatch={() => setPhase('watching')} onPracticeDone={() => setPhase('rewarded')} onRetry={() => setPhase('offer')} />;
}

// -------------------------------------------------------------- the screen
function Shell({
  visible,
  phase,
  loading,
  unavailable,
  practice,
  onWatch,
  onRetry,
  onPracticeDone,
  onReward,
  onGrace,
  onGoPro,
  onClose,
}: Props & { phase: Phase; loading?: boolean; unavailable?: boolean; practice?: boolean; onWatch: () => void; onRetry: () => void; onPracticeDone?: () => void }) {
  const t = useTheme();
  const shown: Phase = unavailable ? 'nofill' : phase;

  // while a real ad is on screen, step out of its way
  if (visible && phase === 'watching' && !practice) return null;

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={shown === 'offer' ? onClose : () => {}}>
      <Backdrop>
        <View style={s.wrap}>
          <View style={{ alignItems: 'center', gap: 14, marginTop: 40 }}>
            <Orb t={t} size={120} casting={shown === 'rewarded'} />
            <Flourish width={180} color={t.accent} />
          </View>

          {practice && phase === 'watching' ? (
            <PracticeAd onDone={onPracticeDone!} />
          ) : (
            <View style={{ alignItems: 'center', gap: 8, paddingHorizontal: 8 }}>
              <Txt v="display" style={{ textAlign: 'center' }}>
                {shown === 'offer' ? 'Out of free scans' : shown === 'rewarded' ? 'Unlocked' : shown === 'skipped' ? 'No unlock this time' : 'No ad available'}
              </Txt>
              <Txt v="flavor" style={{ textAlign: 'center', fontSize: 16, lineHeight: 22 }}>
                {shown === 'offer'
                  ? `Watch one short video ad (up to 30 seconds) and scan as much as you like for the next ${REWARD_MINUTES} minutes.`
                  : shown === 'rewarded'
                  ? `${REWARD_MINUTES} minutes of unlimited scanning, starting now.`
                  : shown === 'skipped'
                  ? 'The ad closed before the end, so it didn’t count. You can try another.'
                  : `No ads are available right now. Have ${NO_FILL_GRACE_SCANS} scans on the house.`}
              </Txt>
            </View>
          )}

          <View style={{ gap: 10 }}>
            {shown === 'offer' && (
              <>
                <Btn title={loading ? 'Finding an ad…' : 'Watch ad'} kind="gold" disabled={loading} onPress={onWatch} />
                {loading ? <ActivityIndicator color={t.accent} /> : null}
                {PRO_FOR_SALE ? <Btn title="Go Pro · no ads" kind="ghost" onPress={onGoPro} /> : null}
                <Btn title="Not now" kind="ghost" onPress={onClose} />
              </>
            )}
            {shown === 'rewarded' && <Btn title="Back to the pile" kind="gold" onPress={onReward} />}
            {shown === 'skipped' && (
              <>
                <Btn title="Try another ad" kind="gold" onPress={onRetry} />
                <Btn title="Not now" kind="ghost" onPress={onClose} />
              </>
            )}
            {shown === 'nofill' && <Btn title={`Take ${NO_FILL_GRACE_SCANS} scans`} kind="gold" onPress={onGrace} />}
            {practice && shown === 'offer' ? (
              <Txt v="small" style={{ textAlign: 'center' }}>
                Practice ad: real ads play in the installed app.
              </Txt>
            ) : null}
          </View>
        </View>
      </Backdrop>
    </Modal>
  );
}

/** 15-second stand-in so the flow can be tried in Expo Go / the browser. */
function PracticeAd({ onDone }: { onDone: () => void }) {
  const t = useTheme();
  const [left, setLeft] = useState(15);
  const prog = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(prog, { toValue: 1, duration: 15000, easing: Easing.linear, useNativeDriver: false }).start();
    const iv = setInterval(() => setLeft((l) => (l <= 1 ? (clearInterval(iv), onDone(), 0) : l - 1)), 1000);
    return () => clearInterval(iv);
  }, []);
  return (
    <View style={{ gap: 10 }}>
      <View style={[s.adBox, { borderColor: t.line }]}>
        <Txt v="label">PRACTICE AD</Txt>
        <Txt v="num" style={{ fontSize: 34, marginTop: 6 }} color={t.value}>
          {left}s
        </Txt>
      </View>
      <View style={{ height: 3, backgroundColor: t.line }}>
        <Animated.View style={{ height: 3, backgroundColor: t.value, width: prog.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, padding: 24, paddingBottom: 40, justifyContent: 'space-between' },
  adBox: { aspectRatio: 1.8, borderWidth: 1, borderStyle: 'dashed', borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
});
