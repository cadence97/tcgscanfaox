import { AppState, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { useStore } from '../store';
import { PriceAlert } from '../types';
import { pricesFor } from './scryfall';
import { feedPrices } from './priceFeed';
import { activeSource, PriceKey } from './priceSources';
import { money } from '../theme';

/**
 * Price watch. Runs when the app opens or comes back to the foreground
 * (at most every 12 h, since Scryfall prices only update once a day),
 * or when you pull "Check prices" in the Hoard.
 * Rising cards land in the Hoard's "Risers" list and fire a local notification.
 *
 * Note: checking while the app is fully closed needs a background task
 * (expo-background-task) in a dev build. Left out to keep the app light.
 */
const EVERY_MS = 12 * 60 * 60 * 1000;

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  });
}

async function ensurePermission() {
  if (Platform.OS === 'web') return false;
  const cur = await Notifications.getPermissionsAsync();
  if (cur.granted) return true;
  if (!cur.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

export async function notify(alerts: PriceAlert[]) {
  if (!alerts.length || !(await ensurePermission())) return;
  const top = [...alerts].sort((a, b) => b.to / b.from - a.to / a.from)[0];
  const pct = Math.round((top.to / top.from - 1) * 100);
  await Notifications.scheduleNotificationAsync({
    content: {
      title: alerts.length === 1 ? `${top.name} is up ${pct}%` : `${alerts.length} of your cards are climbing`,
      body:
        alerts.length === 1
          ? `${money(top.from)} → ${money(top.to)}. Might be time to sell, or sleeve it tighter.`
          : `${top.name} leads at +${pct}% (${money(top.to)}). Open your Collection to see the rest.`,
    },
    trigger: null,
  });
}

let running = false;
export async function checkPrices(force = false): Promise<{ checked: number; alerts: PriceAlert[] } | null> {
  const st = useStore.getState();
  if (running || (!force && (!st.settings.priceWatch || Date.now() - st.lastPriceCheck < EVERY_MS))) return null;
  const ids = [...new Set(st.collections.flatMap((c) => c.cards.map((x) => x.id)).filter((id) => !id.startsWith('mock-') && !id.includes(':')))];
  if (!ids.length) return { checked: 0, alerts: [] };
  running = true;
  try {
    const prices = await pricesFor(ids);
    // merge the extra sources on top when a feed is set up
    const extra = await feedPrices(ids);
    Object.entries(extra).forEach(([id, p]) => (prices[id] = { ...(prices[id] ?? {}), ...p }));
    const fresh = useStore.getState().applyPrices(prices);
    notify(fresh);
    return { checked: ids.length, alerts: fresh };
  } catch {
    return null;
  } finally {
    running = false;
  }
}

/** Testing helper: pretend one of your cards just spiked, to see the whole flow in an emulator. */
export function simulateSpike(): PriceAlert[] {
  const st = useStore.getState();
  const cards = st.collections.flatMap((c) => c.cards).filter((c) => (c.priceUsd ?? 0) >= 0.5);
  if (!cards.length) return [];
  const c = cards[Math.floor(Math.random() * cards.length)];
  const bump = 1.25 + Math.random() * 0.6;
  const key: PriceKey = c.priceFrom ?? (activeSource() === 'auto' ? 'tcg' : (activeSource() as PriceKey));
  const up = (v: number | null) => (v != null ? +(v * bump).toFixed(2) : null);
  const fresh = st.applyPrices({ [c.id]: { [key]: [up(c.priceNonfoil), up(c.priceFoil)] } });
  notify(fresh);
  return fresh;
}

/** Call once from App. */
export function startPriceWatch() {
  setTimeout(() => checkPrices(), 4000);
  const sub = AppState.addEventListener('change', (s) => s === 'active' && checkPrices());
  return () => sub.remove();
}
