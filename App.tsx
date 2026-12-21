import { loadPictureDb } from './src/vision/pictureDb';
import { feedBase } from './src/config/feed';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { useFonts } from 'expo-font';
import { Oxanium_600SemiBold } from '@expo-google-fonts/oxanium/600SemiBold';
import { Oxanium_700Bold } from '@expo-google-fonts/oxanium/700Bold';
import { Oxanium_800ExtraBold } from '@expo-google-fonts/oxanium/800ExtraBold';
import { AlegreyaSans_400Regular_Italic } from '@expo-google-fonts/alegreya-sans/400Regular_Italic';
import { AlegreyaSans_400Regular } from '@expo-google-fonts/alegreya-sans/400Regular';
import { AlegreyaSans_500Medium } from '@expo-google-fonts/alegreya-sans/500Medium';
import { AlegreyaSans_700Bold } from '@expo-google-fonts/alegreya-sans/700Bold';
import { AlegreyaSans_800ExtraBold } from '@expo-google-fonts/alegreya-sans/800ExtraBold';
import { useTheme } from './src/theme';
import { useStore } from './src/store';
import { Backdrop } from './src/components/ui';
import TabBar, { Tab } from './src/components/TabBar';
import ScanScreen from './src/screens/ScanScreen';
import CollectionsScreen from './src/screens/CollectionsScreen';
import DecksScreen from './src/screens/DecksScreen';
import ChatScreen from './src/screens/ChatScreen';
import ProfileScreen from './src/screens/ProfileScreen';
import { startPriceWatch } from './src/services/priceWatch';
import { checkForUpdate } from './src/services/updates';
import { loadNames, setNameFetcher } from './src/scan/names';
import { scryGet } from './src/services/scryfall';
import { UpdateBanner } from './src/components/UpdateBanner';
import { CrashReport } from './src/components/CrashReport';
import { bootCheck, bootOk, saveCrash } from './modules/scan-vision';

// Record fatal JavaScript errors so the next start can show what happened.
const EU = (globalThis as any).ErrorUtils;
if (EU?.setGlobalHandler) {
  const prev = EU.getGlobalHandler?.();
  EU.setGlobalHandler((err: any, isFatal?: boolean) => {
    if (isFatal) saveCrash(`JS error: ${err?.message ?? err}\n${err?.stack ?? ''}`.slice(0, 7000));
    prev?.(err, isFatal);
  });
}
// The previous run's crash report, read once before anything else starts.
const LAST_CRASH = bootCheck();
import { initSfx } from './src/services/sfx';
import { initAds } from './src/services/ads';
import CardViewer from './src/components/CardViewer';
import Tour from './src/components/Tour';
import ErrorBoundary from './src/components/ErrorBoundary';
import * as SplashScreen from 'expo-splash-screen';

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function App() {
  const [tab, setTab] = useState<Tab>('scan');
  const fade = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    fade.setValue(0);
    Animated.timing(fade, { toValue: 1, duration: 220, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }, [tab]);
  const t = useTheme();
  const [fontsReady] = useFonts({
    Oxanium_600SemiBold,
    Oxanium_700Bold,
    Oxanium_800ExtraBold,
    AlegreyaSans_400Regular_Italic,
    AlegreyaSans_400Regular,
    AlegreyaSans_500Medium,
    AlegreyaSans_700Bold,
    AlegreyaSans_800ExtraBold,
  });

  const [crash, setCrash] = useState<string | null>(LAST_CRASH);
  useEffect(() => {
    const ok = setTimeout(bootOk, 10000);
    return () => clearTimeout(ok);
  }, []);

  useEffect(() => {
    initSfx();
    if (!useStore.getState().settings.premium) initAds();
    checkForUpdate();
    // every card name, kept on the phone for instant name matching
    setNameFetcher(scryGet);
    loadNames();
    // the picture database (all four games): downloads once, then weekly
    loadPictureDb(feedBase(useStore.getState().settings.priceFeedUrl)).catch(() => {});
    return startPriceWatch();
  }, []);

  useEffect(() => {
    if (fontsReady) SplashScreen.hideAsync().catch(() => {});
  }, [fontsReady]);

  if (!fontsReady) return <View style={{ flex: 1, backgroundColor: t.bg }} />;
  if (crash)
    return (
      <SafeAreaProvider>
        <CrashReport
          report={crash}
          onContinue={() => {
            useStore.getState().setSettings({ autoScan: false });
            setCrash(null);
          }}
        />
      </SafeAreaProvider>
    );

  return (
    <ErrorBoundary>
    <SafeAreaProvider>
      <StatusBar style="light" />
      <Backdrop>
        <SafeAreaView edges={['top']} style={{ flex: 1 }}>
          <UpdateBanner />
          <View style={{ flex: 1 }}>
            {/* Scan stays mounted so the pile, auto-scan and timers survive tab hops */}
            <View style={[StyleSheet.absoluteFill, tab !== 'scan' && styles.hidden]}>
              <ScanScreen active={tab === 'scan'} goPro={() => setTab('profile')} />
            </View>
            {tab !== 'scan' && (
              <Animated.View style={{ flex: 1, opacity: fade, transform: [{ translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }}>
                {tab === 'collections' && <CollectionsScreen />}
                {tab === 'decks' && <DecksScreen />}
                {tab === 'ask' && <ChatScreen />}
                {tab === 'profile' && <ProfileScreen />}
              </Animated.View>
            )}
          </View>
          <TabBar tab={tab} onChange={setTab} />
          <CardViewer />
          <Tour />
        </SafeAreaView>
      </Backdrop>
    </SafeAreaProvider>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  hidden: { opacity: 0, pointerEvents: 'none', zIndex: -1 },
});
