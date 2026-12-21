import { ADS_ENABLED } from './config/ads';
import { PRO_FOR_SALE } from './config/pro';
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ScanLogEntry, ScannedCard, Collection, Deck, DeckFormat, ChatMsg, Condition, ConfettiKind, PriceAlert, SetInfo } from './types';
import { dayKey, yesterdayKey, questsFor, streakMult, QuestStat } from './services/quests';
import type { ThemeId } from './theme';
import type { Game } from './games/types';
import { setShowNzd } from './theme';
import { loadFx } from './services/fx';
import { isShiny } from './games/types';
import { priceFor } from './games/price';
import { activeSource, currencyOf, Currency, pick, PriceMap, setActiveSource, SourceId } from './services/priceSources';
import { uid } from './services/scryfall';

export const FREE_SCANS = 10;
export const UNLIMITED_MS = 30 * 60 * 1000;
export const AD_SECONDS = 15;

const COLL_COLORS = ['#C9A24A', '#7FA7C9', '#9BBF6A', '#B86A5A', '#9B7FC0', '#D08B4A', '#6FB3A8'];

export const CONDITION_MULT: Record<Condition, number> = { NM: 1, LP: 0.85, MP: 0.7, HP: 0.5, DMG: 0.3 };

/** The next finish for the foil button: Magic flips foil; Pokémon cycles normal → holo → reverse. */
export function nextFinish(c: ScannedCard): ScannedCard {
  if (!c.game || c.game === 'mtg' || !c.finishes?.length) return { ...c, foil: !c.foil, finish: undefined, finishLocked: true };
  const list = c.finishes;
  const i = list.indexOf(c.finish ?? list[0]);
  const f = list[(i + 1) % list.length];
  return { ...c, finish: f, foil: isShiny(f), finishConfidence: undefined, finishLocked: true };
}

/** Recompute price from finish + condition. Call after any edit. */
export function withPrice(c: ScannedCard): ScannedCard {
  // Pokémon / One Piece / Riftbound: priced per finish (normal, holo, reverse, foil)
  if (c.game && c.game !== 'mtg' && c.finishPrices) {
    const f = c.finish ?? (c.foil ? 'foil' : 'normal');
    const base = priceFor(c.finishPrices, f);
    const m = CONDITION_MULT[c.condition ?? 'NM'] * (c.langFactor ?? 1);
    return { ...c, finish: f, foil: isShiny(f), priceUsd: base == null ? null : Math.round(base * m * 100) / 100 };
  }
  if (c.prices) {
    const p = pick(c.prices, activeSource());
    c = { ...c, priceNonfoil: p.n, priceFoil: p.f, priceFrom: p.from };
  }
  const base = c.foil ? c.priceFoil ?? c.priceNonfoil : c.priceNonfoil ?? c.priceFoil;
  const m = CONDITION_MULT[c.condition ?? 'NM'] * (c.langFactor ?? 1);
  return { ...c, priceUsd: base == null ? null : Math.round(base * m * 100) / 100 };
}

export interface Settings {
  bulkPaid: number; // $ paid for the lot
  bulkCount: number; // cards in the lot
  dropThreshold: number; // $ value that triggers a drop
  premium: boolean;
  boostDrops: boolean; // testing helper
  liveCamera: boolean;
  haptics: boolean;
  autoScan: boolean;
  /** developer's own phone: always show Google test ads (never view or tap your own live ads) */
  devTestAds: boolean;
  aiEndpoint: string; // your Cloudflare Worker URL (see /server)
  geminiKey: string; // testing only: direct key, stored on device
  theme: ThemeId;
  confetti: 'auto' | ConfettiKind;
  priceWatch: boolean;
  watchPct: number; // alert when a card rises this % above its baseline
  priceSource: SourceId;
  priceFeedUrl: string; // your hosted MTGJSON shards (server/build-prices.mjs)
  seenTour: boolean;
  sound: boolean;
  uiSounds: boolean;
  soundVolume: number; // 0..1
  /** which game to read: 'auto' tells them apart from the card's text */
  gameMode: 'auto' | Game;
  /** show prices in NZ dollars (converted daily from USD) */
  showNzd: boolean;
  /** show the foil detector's raw scores on the scan screen, for tuning */
  foilReadout: boolean;
  /** price multiplier per language when a card has no price of its own (see services/language.ts) */
  langFactors: Record<string, number>;
}

interface State {
  settings: Settings;
  session: ScannedCard[];
  /** what the scanner decided for each scan, and your corrections (newest first, max 1000) */
  scanLog: ScanLogEntry[];
  clearScanLog: () => void;
  sessionStarted: number;
  freeUsed: number;
  unlimitedUntil: number;
  xp: number;
  lifetimeScans: number;
  lifetimeValue: number;
  lifetimeByCur: Partial<Record<Currency, number>>; // value found, kept per currency so € and $ never mix
  bestDrop: ScannedCard | null;
  collections: Collection[];
  decks: Deck[];
  chat: ChatMsg[];
  daily: { day: string; counts: Record<QuestStat, number>; claimed: string[] };
  streak: { count: number; best: number; lastDay: string };
  alerts: PriceAlert[];
  lastPriceCheck: number;
  sets: Record<string, SetInfo>;

  setSettings: (s: Partial<Settings>) => void;
  // gating
  needsAd: () => boolean;
  grantUnlimited: () => void;
  grantGrace: (scans: number) => void;
  adsWatched: number;
  // session
  addScan: (c: ScannedCard, xp: number) => void;
  toggleFoil: (uid: string) => void;
  updateScan: (uid: string, next: ScannedCard) => void;
  /** the scanner's own later correction (not counted as a manual fix) */
  refineScan: (uid: string, next: ScannedCard) => void;
  removeScan: (uid: string) => void;
  clearSession: () => void;
  // collections
  createCollection: (name: string) => string;
  deleteCollection: (id: string) => void;
  renameCollection: (id: string, name: string) => void;
  addToCollections: (ids: string[], cards: ScannedCard[]) => void;
  removeFromCollection: (collId: string, cardUid: string) => void;
  updateInCollection: (collId: string, cardUid: string, card: ScannedCard) => void;
  /** fill in details (border, language…) on stored cards, matched by Scryfall id */
  patchCards: (byId: Record<string, Partial<ScannedCard>>) => void;
  /** mark a copy as bought as a single (wherever it is) */
  setSingle: (uid: string, single: boolean) => void;
  // decks
  createDeck: (name: string, format: DeckFormat) => string;
  deleteDeck: (id: string) => void;
  setDeckQty: (deckId: string, card: ScannedCard, qty: number) => void;
  // chat
  pushChat: (m: ChatMsg) => void;
  clearChat: () => void;
  resetAll: () => void;
  // quests + streak
  bump: (stat: QuestStat, n?: number) => void;
  claimQuest: (id: string) => number; // returns XP granted
  // price watch
  applyPrices: (prices: Record<string, PriceMap>, silent?: boolean) => PriceAlert[];
  setPriceSource: (src: SourceId) => void;
  markAlertsSeen: () => void;
  clearAlerts: () => void;
  cacheSets: (s: SetInfo[]) => void;
}

const zeroCounts = (): Record<QuestStat, number> => ({ scans: 0, drops: 0, foils: 0, files: 0, fixes: 0, value: 0 });

const initial = {
  scanLog: [] as ScanLogEntry[],
  settings: {
    bulkPaid: 20,
    bulkCount: 1000,
    dropThreshold: 1,
    premium: false,
    boostDrops: true,
    liveCamera: true,
    haptics: true,
    autoScan: true,
    devTestAds: false,
    aiEndpoint: '',
    geminiKey: '',
    theme: 'faox',
    confetti: 'auto',
    priceWatch: true,
    watchPct: 20,
    priceSource: 'auto',
    priceFeedUrl: '',
    seenTour: false,
    sound: true,
    uiSounds: false,
    soundVolume: 0.8,
    gameMode: 'auto',
    showNzd: true,
    foilReadout: false,
    langFactors: {},
  } as Settings,
  session: [] as ScannedCard[],
  sessionStarted: Date.now(),
  freeUsed: 0,
  unlimitedUntil: 0,
  xp: 0,
  lifetimeScans: 0,
  lifetimeValue: 0,
  adsWatched: 0,
  lifetimeByCur: {} as Partial<Record<Currency, number>>,
  bestDrop: null as ScannedCard | null,
  collections: [] as Collection[],
  decks: [] as Deck[],
  chat: [] as ChatMsg[],
  daily: { day: '', counts: zeroCounts(), claimed: [] as string[] },
  streak: { count: 0, best: 0, lastDay: '' },
  alerts: [] as PriceAlert[],
  lastPriceCheck: 0,
  sets: {} as Record<string, SetInfo>,
};

export const printKey = (c: ScannedCard) => `${c.id}|${c.foil ? 'f' : 'n'}`;

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      ...initial,
      setSettings: (s) => {
        if (s.showNzd !== undefined) setShowNzd(s.showNzd);
        set({ settings: { ...get().settings, ...s } });
      },

      needsAd: () => {
        const { settings, freeUsed, unlimitedUntil } = get();
        if (!ADS_ENABLED) return false; // beta: unlimited
        if (settings.premium) return false;
        if (Date.now() < unlimitedUntil) return false;
        return freeUsed >= FREE_SCANS;
      },
      grantUnlimited: () => set({ unlimitedUntil: Date.now() + UNLIMITED_MS, freeUsed: FREE_SCANS, adsWatched: get().adsWatched + 1 }),
      grantGrace: (n) => set({ freeUsed: Math.max(0, get().freeUsed - n) }),

      addScan: (c, xp) => {
        const s = get();
        const inUnlimited = Date.now() < s.unlimitedUntil;
        const best = !s.bestDrop || (c.priceUsd ?? 0) > (s.bestDrop.priceUsd ?? 0) ? c : s.bestDrop;
        const meta = c.scanMeta;
        const entry: ScanLogEntry | null = meta
          ? { uid: c.uid, at: Date.now(), game: c.game ?? 'mtg', how: meta.how, id: c.id, name: c.name, set: c.setCode, number: c.collectorNumber, variant: c.variant, lang: c.lang, marks: (c.marks ?? []).join(' '), foil: c.foil, needsCheck: !!c.needsCheck, close: c.alternatives?.length ?? 0, d: meta.d, ms: meta.ms, sharp: meta.sharp, glare: meta.glare }
          : null;
        set({
          scanLog: entry ? [entry, ...s.scanLog].slice(0, 1000) : s.scanLog,
          session: [c, ...s.session],
          freeUsed: s.settings.premium || inUnlimited ? s.freeUsed : s.freeUsed + 1,
          xp: s.xp + xp,
          lifetimeScans: s.lifetimeScans + 1,
          lifetimeValue: s.lifetimeValue + (c.priceUsd ?? 0),
          lifetimeByCur: { ...s.lifetimeByCur, [currencyOf(activeSource())]: (s.lifetimeByCur[currencyOf(activeSource())] ?? 0) + (c.priceUsd ?? 0) },
          bestDrop: best,
        });
        const g = get();
        g.bump('scans');
        g.bump('value', c.priceUsd ?? 0);
        if ((c.priceUsd ?? 0) >= s.settings.dropThreshold) g.bump('drops');
        if (c.foil) g.bump('foils');
      },
      // Magic: foil on/off. Other games: step through the finishes the printing exists in
      toggleFoil: (u) => set({ session: get().session.map((c) => (c.uid !== u ? c : withPrice(nextFinish(c)))) }),
      updateScan: (u, next) => {
        // your fix: note what changed against what the scanner said (for the scan log)
        const before = get().session.find((c) => c.uid === u);
        if (before) {
          set({
            scanLog: get().scanLog.map((e) =>
              e.uid !== u
                ? e
                : {
                    ...e,
                    correctedTo: next.id !== before.id ? next.id : e.correctedTo,
                    correctedName: next.id !== before.id ? `${next.name} (${next.setCode} ${next.collectorNumber})` : e.correctedName,
                    correctedLang: (next.lang ?? 'en') !== (before.lang ?? 'en') ? next.lang ?? 'en' : e.correctedLang,
                    correctedFoil: next.foil !== before.foil ? next.foil : e.correctedFoil,
                  }
            ),
          });
        }
        set({ session: get().session.map((c) => (c.uid !== u ? c : withPrice({ ...next, uid: c.uid, scannedAt: c.scannedAt }))) });
        get().bump('fixes');
      },
      refineScan: (u, next) =>
        set({
          session: get().session.map((c) => (c.uid !== u ? c : withPrice({ ...next, uid: c.uid, scannedAt: c.scannedAt }))),
          scanLog: get().scanLog.map((e) => (e.uid !== u ? e : { ...e, refinedTo: next.id !== e.id ? next.id : e.refinedTo, lang: next.lang ?? e.lang, foil: next.foil, needsCheck: !!next.needsCheck, marks: (next.marks ?? []).join(' ') || e.marks })),
        }),
      clearScanLog: () => set({ scanLog: [] }),
      removeScan: (u) => set({ session: get().session.filter((c) => c.uid !== u) }),
      clearSession: () => set({ session: [], sessionStarted: Date.now() }),

      createCollection: (name) => {
        const id = uid();
        const cols = get().collections;
        set({
          collections: [
            ...cols,
            { id, name: name.trim() || 'New Collection', color: COLL_COLORS[cols.length % COLL_COLORS.length], createdAt: Date.now(), cards: [] },
          ],
        });
        return id;
      },
      deleteCollection: (id) => set({ collections: get().collections.filter((c) => c.id !== id) }),
      renameCollection: (id, name) =>
        set({ collections: get().collections.map((c) => (c.id === id ? { ...c, name } : c)) }),
      addToCollections: (ids, cards) => {
        set({
          collections: get().collections.map((col) =>
            ids.includes(col.id)
              ? { ...col, cards: [...cards.map((c) => ({ ...c, alternatives: undefined, scanMeta: undefined, uid: uid(), watchBase: c.priceUsd })), ...col.cards] }
              : col
          ),
        });
        get().bump('files');
      },
      setSingle: (uid, single) => {
        const f = (x: ScannedCard) => (x.uid === uid ? { ...x, single } : x);
        set({ collections: get().collections.map((c) => ({ ...c, cards: c.cards.map(f) })), session: get().session.map(f) });
      },
      patchCards: (byId) =>
        set({
          collections: get().collections.map((c) => ({ ...c, cards: c.cards.map((x) => (byId[x.id] ? { ...x, ...byId[x.id] } : x)) })),
          session: get().session.map((x) => (byId[x.id] ? { ...x, ...byId[x.id] } : x)),
        }),
      updateInCollection: (collId, cardUid, card) =>
        set({ collections: get().collections.map((c) => (c.id === collId ? { ...c, cards: c.cards.map((x) => (x.uid === cardUid ? { ...card, uid: cardUid } : x)) } : c)) }),
      removeFromCollection: (collId, cardUid) =>
        set({
          collections: get().collections.map((col) =>
            col.id === collId ? { ...col, cards: col.cards.filter((c) => c.uid !== cardUid) } : col
          ),
        }),

      createDeck: (name, format) => {
        const id = uid();
        set({ decks: [...get().decks, { id, name: name.trim() || 'New Deck', format, createdAt: Date.now(), entries: [] }] });
        return id;
      },
      deleteDeck: (id) => set({ decks: get().decks.filter((d) => d.id !== id) }),
      setDeckQty: (deckId, card, qty) =>
        set({
          decks: get().decks.map((d) => {
            if (d.id !== deckId) return d;
            const key = printKey(card);
            const rest = d.entries.filter((e) => e.key !== key);
            if (qty <= 0) return { ...d, entries: rest };
            const existing = d.entries.find((e) => e.key === key);
            return existing
              ? { ...d, entries: d.entries.map((e) => (e.key === key ? { ...e, qty } : e)) }
              : { ...d, entries: [...rest, { key, card, qty }] };
          }),
        }),

      pushChat: (m) => set({ chat: [...get().chat, m].slice(-60) }),
      clearChat: () => set({ chat: [] }),
      resetAll: () => set({ ...initial, sessionStarted: Date.now() }),

      bump: (stat, n = 1) => {
        const today = dayKey();
        let { daily, streak } = get();
        if (daily.day !== today) daily = { day: today, counts: zeroCounts(), claimed: [] };
        if (stat === 'scans' && streak.lastDay !== today) {
          const count = streak.lastDay === yesterdayKey() ? streak.count + 1 : 1;
          streak = { count, best: Math.max(streak.best, count), lastDay: today };
        }
        set({ daily: { ...daily, counts: { ...daily.counts, [stat]: daily.counts[stat] + n } }, streak });
      },
      claimQuest: (id) => {
        const { daily, streak, xp } = get();
        if (daily.day !== dayKey() || daily.claimed.includes(id)) return 0;
        const q = questsFor(daily.day).find((x) => x.id === id);
        if (!q || daily.counts[q.stat] < q.goal) return 0;
        const gain = Math.round(q.xp * streakMult(streak.count));
        set({ xp: xp + gain, daily: { ...daily, claimed: [...daily.claimed, id] } });
        return gain;
      },

      setPriceSource: (src) => {
        setActiveSource(src);
        const re = (c: ScannedCard) => {
          const n = withPrice(c);
          return { ...n, watchBase: n.priceUsd }; // new currency, new baseline
        };
        const s = get();
        set({
          settings: { ...s.settings, priceSource: src },
          session: s.session.map(re),
          collections: s.collections.map((col) => ({ ...col, cards: col.cards.map(re) })),
          decks: s.decks.map((d) => ({ ...d, entries: d.entries.map((e) => ({ ...e, card: withPrice(e.card) })) })),
          bestDrop: s.bestDrop ? withPrice(s.bestDrop) : null,
        });
      },
      applyPrices: (prices, silent = false) => {
        const { settings, collections, alerts } = get();
        const fresh: PriceAlert[] = [];
        const alerted = new Set<string>();
        const cols = collections.map((col) => ({
          ...col,
          cards: col.cards.map((c) => {
            const p = prices[c.id];
            if (!p) return c;
            const next = withPrice({ ...c, prices: { ...(c.prices ?? {}), ...p } });
            const base = c.watchBase ?? c.priceUsd;
            const now = next.priceUsd;
            const key = `${c.id}|${c.foil}`;
            // ignore penny noise: needs to be worth 50c and up by the set %
            if (!silent && settings.priceWatch && base && now && now >= 0.5 && now >= base * (1 + settings.watchPct / 100)) {
              if (!alerted.has(key)) {
                alerted.add(key);
                fresh.push({ id: uid(), cardId: c.id, name: c.name, setCode: c.setCode, foil: c.foil, image: c.image, from: base, to: now, at: Date.now(), seen: false });
              }
              return { ...next, watchBase: now }; // next alert needs another full jump
            }
            return { ...next, watchBase: base };
          }),
        }));
        // the open pile picks up new prices too (no alerts for unfiled cards)
        const session = get().session.map((c) => (prices[c.id] ? withPrice({ ...c, prices: { ...(c.prices ?? {}), ...prices[c.id] } }) : c));
        set({ collections: cols, session, alerts: [...fresh, ...alerts].slice(0, 50), lastPriceCheck: silent ? get().lastPriceCheck : Date.now() });
        return fresh;
      },
      markAlertsSeen: () => set({ alerts: get().alerts.map((a) => ({ ...a, seen: true })) }),
      clearAlerts: () => set({ alerts: [] }),
      cacheSets: (list) => {
        const sets = { ...get().sets };
        list.forEach((x) => (sets[x.code] = x));
        set({ sets });
      },
    }),
    {
      name: 'tcgscanfaox-v1',
      version: 5,
      storage: createJSONStorage(() => AsyncStorage),
      // keep old saves working when new settings appear
      merge: (persisted: any, current) => ({
        ...current,
        ...persisted,
        settings: { ...current.settings, ...(persisted?.settings ?? {}) },
        lifetimeByCur: persisted?.lifetimeByCur ?? (persisted?.lifetimeValue ? { USD: persisted.lifetimeValue } : {}),
      }),
      migrate: (p: any, from: number) => {
        // v3: real camera scanning arrives, and it's hands-free by default
        if (from < 3 && p?.settings) p.settings.autoScan = true;
        // v4: Pro was a free switch in test builds; it isn't sold yet, so test Pro ends here
        if (from < 4 && p?.settings && !PRO_FOR_SALE) p.settings.premium = false;
        return p;
      },
      onRehydrateStorage: () => (state) => {
        if (state) {
          setActiveSource(state.settings.priceSource ?? 'auto');
          setShowNzd(state.settings.showNzd ?? true);
          loadFx(state.settings.priceFeedUrl).catch(() => {});
        }
      },
    }
  )
);

/** Per-card cost from the bulk-buy setting. */
export const costPerCard = (s: Settings) => (s.bulkCount > 0 ? s.bulkPaid / s.bulkCount : 0);

/** Level curve: each level needs a bit more XP. */
export function levelInfo(xp: number) {
  let lvl = 1;
  let need = 50;
  let rest = xp;
  while (rest >= need) {
    rest -= need;
    lvl++;
    need = Math.round(need * 1.25);
  }
  return { level: lvl, into: rest, need, pct: rest / need };
}
