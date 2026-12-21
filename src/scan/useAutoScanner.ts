import { RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { CameraView } from 'expo-camera';
import { ScannedCard } from '../types';
import { detailLook, glance, look, Look, Rect } from './capture';
import { cluesFrom } from './parse';
import type { Quad } from './layout';
import { identify, quickName, refineByArt, sameName } from './match';
import { detectGame } from '../games/detect';
import { identifyOther } from '../games/identify';
import type { Game } from '../games/types';
import { FINISH_LABEL } from '../games/types';
import { FoilVerdict, FoilWatcher } from './foil';
import { useStore, withPrice } from '../store';
import { judgeQuality } from './quality';
import { identifyByPicture, pictureVerdict } from '../vision/byPicture';
import { refineWithDetail } from '../vision/detail';
import { detectLanguage, promoMarks } from './details';
import { inLanguage } from '../services/language';
import { mapCard } from '../services/scryfall';
import { candidateToCard } from '../games/identify';

/**
 * The hands-free loop, built for speed (name first, printing second).
 *
 *   searching ─card edges─▶ found ─same spot twice─▶ locked ─title read─▶ reading
 *        ▲                                                                   │ name matched
 *        │                                                    ┌─── matched ◀─┘ (card added)
 *        └──────── card taken away ◀──── hold (same card still there) ◀──┘
 *
 *  - Frames come from the live preview (no shutter), several per second.
 *  - The name is matched on the phone against every card name, so it appears at once;
 *    the card is added as soon as the printing lookup returns.
 *  - The printing is then checked against the artwork in the background, and swapped
 *    if another printing's art is clearly closer (onRefine).
 *  - If a card sits in the frame but glances can't read it, one sharp photo is taken.
 *  - The same card isn't added twice in a row unless it leaves the frame in between.
 */
export type ScanPhase = 'off' | 'searching' | 'found' | 'locked' | 'reading' | 'matched' | 'hold' | 'unsure';
export type ScanHint = null | 'closer' | 'steady' | 'tilt' | 'glare' | 'dark';

interface Opts {
  cam: RefObject<CameraView | null>;
  finder: { w: number; h: number };
  card: Rect;
  enabled: boolean;
  /** return false to refuse: the card will be offered again */
  onCard: (c: ScannedCard) => boolean;
  /** a better printing (by artwork) for a card already added */
  onRefine?: (uid: string, c: ScannedCard) => void;
}

/** how far along each phase is, for the filling outline */
export const PROGRESS: Record<ScanPhase, number> = { off: 0, searching: 0, found: 0.3, locked: 0.55, reading: 0.8, matched: 1, hold: 1, unsure: 0.45 };

const centre = (q: Quad) => [(q[0] + q[2] + q[4] + q[6]) / 4, (q[1] + q[3] + q[5] + q[7]) / 4];

export function useAutoScanner({ cam, finder, card, enabled, onCard, onRefine }: Opts) {
  const [phase, setPhase] = useState<ScanPhase>('off');
  const [lastMs, setLastMs] = useState(0);
  const [quad, setQuad] = useState<Quad | null>(null);
  const [hint, setHint] = useState<ScanHint>(null);
  /** the name as soon as it's recognised (before the printing is known) */
  const [seenName, setSeenName] = useState<string | null>(null);
  const busy = useRef(false);
  const blank = useRef(0);
  const prevQuad = useRef<Quad | null>(null);
  const unread = useRef(0); // looks with a card in view but no readable title
  const lastName = useRef<string | null>(null);
  const pending = useRef<string | null>(null);
  /** the card last added, while it's still in view: the foil detector keeps watching it */
  const lastCard = useRef<ScannedCard | null>(null);
  const foil = useRef(new FoilWatcher());
  const lastGame = useRef<Game | null>(null);
  /** the card that has had its detail look (one per card) */
  const detailDone = useRef<string | null>(null);
  /** the held card has had a sharp enough frame for its detail look */
  const detailReady = useRef<string | null>(null);
  const detailTries = useRef(0);
  /** when the current card first appeared in the frame (for time-to-recognise) */
  const firstSeen = useRef(0);
  const [foilSeen, setFoilSeen] = useState<FoilVerdict | null>(null);
  const [game, setGame] = useState<Game | null>(null);
  const geo = useRef({ finder, card });
  geo.current = { finder, card };
  const cbs = useRef({ onCard, onRefine });
  cbs.current = { onCard, onRefine };

  /** First-pass extras for a fresh match: promo marks seen, language, the close matches. */
  const finish = async (c: ScannedCard, seen: Look, alts: ScannedCard[], how: 'picture' | 'text' | 'code', d?: number): Promise<ScannedCard> => {
    const g = c.game ?? 'mtg';
    const marks = promoMarks(seen.placed, g);
    const scanMeta = { how, d, ms: firstSeen.current ? Date.now() - firstSeen.current : seen.ms, sharp: seen.quality?.sharp, glare: seen.quality?.glare };
    let out: ScannedCard = { ...c, scanMeta, marks: marks.length ? marks : undefined, alternatives: alts.filter((a) => a.id !== c.id).slice(0, 5) };
    const lang = detectLanguage(seen.placed, g, seen.cjk ?? []);
    if (lang.lang && lang.lang !== (out.lang ?? 'en')) out = await inLanguage(out, lang.lang).catch(() => out);
    return out;
  };

  /**
   * Picture match → card. Returns undefined when the picture didn't settle it (fall back to
   * text), null when it did but there's nothing new to add (same card still in view).
   */
  const handlePicture = async (seen: Look, pic: { g: string; i: number; d: number }[], manual: boolean): Promise<ScannedCard | null | undefined> => {
    setPhase('reading');
    const clues = seen.footer.length || seen.title.length ? cluesFrom(seen.title, seen.footer) : null;
    if (clues) clues.marks = promoMarks(seen.placed, 'mtg');
    const m = await identifyByPicture(pic, clues, seen.placed, seen.border).catch(() => null);
    if (!m) return undefined;
    m.card = await finish(m.card, seen, m.group, 'picture', m.distance);
    lastGame.current = m.game;
    setGame(m.game);
    const key = `${m.card.id}|${m.card.variant ?? ''}`;
    if (!manual && lastName.current === key) {
      setPhase('hold');
      return null;
    }
    // a confident picture is trusted at once; a so-so one must be seen twice
    if (!manual && m.confidence !== 'exact' && pending.current !== key) {
      pending.current = key;
      return null;
    }
    pending.current = null;
    if (!cbs.current.onCard(m.card)) return null;
    lastName.current = key;
    lastCard.current = m.card;
    foil.current.reset(m.card.uid);
    detailTries.current = 0;
    setSeenName(m.card.flavorName ?? (m.card.variant ? `${m.card.name} · ${m.card.variant}` : m.card.name));
    setPhase('matched');
    return m.card;
  };

  /** Pokémon / One Piece / Riftbound: the printed code finds the card, the picture finds the printing */
  const handleOther = async (g: Exclude<Game, 'mtg'>, seen: Look, manual: boolean, steady: boolean): Promise<ScannedCard | null> => {
    if (!seen.placed.length) return null;
    setPhase('reading');
    const m = await identifyOther(g, seen.placed, seen.cardPrint).catch(() => null);
    if (!m) {
      setPhase(seen.quad ? (steady ? 'locked' : 'found') : 'unsure');
      return null;
    }
    m.card = await finish(m.card, seen, m.candidates.slice(0, 6).map((c) => candidateToCard(g, c)), 'code');
    const key = `${m.card.id}|${m.card.variant ?? ''}`;
    if (!manual && lastName.current === key) {
      setPhase('hold');
      return null;
    }
    if (!manual && m.confidence !== 'exact' && pending.current !== key) {
      pending.current = key; // a shaky read must be seen twice
      return null;
    }
    pending.current = null;
    if (!cbs.current.onCard(m.card)) return null;
    lastName.current = key;
    lastCard.current = m.card;
    foil.current.reset(m.card.uid);
    detailTries.current = 0;
    setSeenName(m.card.variant ? `${m.card.name} · ${m.card.variant}` : m.card.name);
    setPhase('matched');
    return m.card;
  };

  const handle = useCallback(async (seen: Look, manual: boolean): Promise<ScannedCard | null> => {
    setLastMs(seen.ms);
    // outline: keep it through one blank look so it doesn't flicker
    if (seen.quad) {
      blank.current = 0;
      setQuad(seen.quad);
    } else if (++blank.current >= 2) setQuad(null);
    const q = judgeQuality(seen.quality);
    setHint(
      seen.far ? 'closer'
      : seen.quad && q.hint === 'glare' ? 'glare'
      : seen.quad && q.hint === 'dark' ? 'dark'
      : seen.quad && !seen.anyText ? 'steady'
      : lastCard.current && seen.quad && !foil.current.judge(lastCard.current.game ?? 'mtg').finish ? 'tilt'
      : null
    );

    // still there? (centre moved less than 8% of the frame since last look)
    const steady =
      !!seen.quad &&
      !!prevQuad.current &&
      Math.hypot(centre(seen.quad)[0] - centre(prevQuad.current)[0], centre(seen.quad)[1] - centre(prevQuad.current)[1]) < geo.current.finder.w * 0.08;
    if (seen.quad && !prevQuad.current) firstSeen.current = Date.now() - seen.ms;
    prevQuad.current = seen.quad;

    // foil / holo / reverse: judge the card that's still in view from its shine over several frames
    const held = lastCard.current;
    if (held && seen.quad && seen.shine) {
      foil.current.push(held.uid, seen.shine);
      const v = foil.current.judge(held.game ?? 'mtg', held.finishes ?? (held.priceFoil != null ? ['normal', 'foil'] : ['normal']));
      setFoilSeen(v);
      const now = held.finish ?? (held.foil ? 'foil' : 'normal');
      if (v.finish && v.finish !== now && v.confidence >= 0.6 && !held.finishLocked) {
        const next = withPrice({ ...held, finish: held.game && held.game !== 'mtg' ? v.finish : undefined, foil: v.finish !== 'normal', finishConfidence: v.confidence });
        lastCard.current = next;
        cbs.current.onRefine?.(held.uid, next);
      }
    }

    // the detail look for the held card waits for a sharp, glare-free frame (or gives up waiting)
    if (held && seen.quad && detailDone.current !== held.uid && detailReady.current !== held.uid) {
      detailTries.current++;
      if (q.readText || detailTries.current >= 6) detailReady.current = held.uid;
    }

    // too much glare to recognise anything (tools/bench-quality: >20% blown out → 40%): ask, don't guess
    if (seen.quad && !manual && !q.recognise) {
      setPhase('found');
      return null;
    }

    // 1. by picture: the whole card against every card image of all four games
    const mode = useStore.getState().settings.gameMode ?? 'auto';
    const pic = (seen.picture ?? []).filter((h) => mode === 'auto' || h.g === mode);
    if (pictureVerdict(pic).use) {
      const got = await handlePicture(seen, pic, manual);
      if (got !== undefined) return got;
    }

    // 2. by text: which game? the setting can pin it; otherwise the card's own text tells
    const g: Game | null = mode !== 'auto' ? mode : detectGame(seen.placed, null);
    if (g) {
      lastGame.current = g;
      setGame(g);
    }
    if (g && g !== 'mtg') return handleOther(g, seen, manual, steady);

    let clues = cluesFrom(seen.title, seen.footer);
    if (!clues.title && seen.whole.length) clues = { ...cluesFrom(seen.whole, []), set: clues.set, number: clues.number, artist: clues.artist, year: clues.year, modernFooter: clues.modernFooter, lang: clues.lang, total: clues.total, star: clues.star };
    clues.marks = promoMarks(seen.placed, 'mtg');

    if (!clues.title && !clues.set) {
      if (!seen.quad && blank.current >= 2) {
        // card taken away: the next one may be another copy of the same card
        lastName.current = null;
        pending.current = null;
        lastCard.current = null;
        foil.current.reset();
        setFoilSeen(null);
        setSeenName(null);
        setPhase('searching');
      } else if (seen.quad) {
        unread.current++;
        setPhase((p) => (p === 'hold' ? 'hold' : steady ? 'locked' : 'found'));
      }
      return null;
    }
    unread.current = 0;

    // instant name from the on-phone list
    const fast = clues.title ? quickName(clues.title) : null;
    if (!manual && fast && lastName.current && sameName(fast, lastName.current)) {
      setPhase('hold');
      return null;
    }
    if (fast) setSeenName(fast);
    setPhase('reading');

    if (!clues.marks) clues.marks = promoMarks(seen.placed, 'mtg');
    const m = await identify(clues, seen.border);
    if (!m) {
      setPhase('unsure');
      return null;
    }
    m.card = await finish(m.card, seen, (m.candidates ?? []).slice(0, 6).map((c: any) => mapCard(c, !(c.finishes ?? ['nonfoil']).includes('nonfoil'))), 'text');
    if (!manual && lastName.current && sameName(m.card.name, lastName.current)) {
      setPhase('hold');
      return null;
    }
    // a shaky name-only read must be seen twice; a clean one is trusted straight away
    const clean = m.confidence === 'exact' || (fast && sameName(fast, m.card.name) && clues.title && sameName(clues.title, m.card.name));
    if (!manual && !clean && pending.current !== m.card.name) {
      pending.current = m.card.name;
      return null;
    }
    pending.current = null;
    if (!cbs.current.onCard(m.card)) return null;
    lastCard.current = m.card;
    foil.current.reset(m.card.uid);
    detailTries.current = 0;
    lastName.current = m.card.name;
    setSeenName(m.card.name);
    setPhase('matched');

    // background: confirm the printing by its artwork
    if (m.confidence !== 'exact' && seen.art && cbs.current.onRefine) {
      refineByArt(m, seen.art)
        .then((better) => better && cbs.current.onRefine?.(m.card.uid, better.card))
        .catch(() => {});
    }
    return m.card;
  }, []);

  const once = useCallback(
    async (manual: boolean): Promise<ScannedCard | null> => {
      const c = cam.current;
      if (!c || busy.current || !geo.current.finder.w) return null;
      busy.current = true;
      try {
        // one detail look per card, while it's still held: sharper text, language, close-ups
        const held = lastCard.current;
        if (!manual && held && detailDone.current !== held.uid && detailReady.current === held.uid) {
          detailDone.current = held.uid;
          const d = await detailLook(c, geo.current.finder, geo.current.card).catch(() => null);
          if (d?.quad && lastCard.current?.uid === held.uid) {
            const lines = d.cardLines?.length ? d.cardLines : d.placed;
            const r = await refineWithDetail(held, lines, d.regions, d.cjk ?? []).catch(() => null);
            if (r?.changed && lastCard.current?.uid === held.uid) {
              lastCard.current = r.card;
              // keep the same kind of key the path that added it uses (picture/other: id, Magic text: name)
              lastName.current = lastName.current?.includes('|') ? `${r.card.id}|${r.card.variant ?? ''}` : r.card.name;
              setSeenName(r.card.flavorName ?? (r.card.variant ? `${r.card.name} · ${r.card.variant}` : r.card.name));
              cbs.current.onRefine?.(held.uid, r.card);
            }
          }
          return null;
        }
        // fast frame first; a real photo when the frame copy isn't available, on the orb
        // tap, or when a card has sat there unread for a few looks (focus / glare)
        const wantPhoto = manual || unread.current >= 4;
        let seen = wantPhoto ? null : await glance(c, geo.current.finder, geo.current.card);
        if (!seen) {
          if (!wantPhoto) unread.current = Math.max(unread.current, 4); // preview copy failed: photos it is
          seen = await look(c, geo.current.finder, geo.current.card);
          if (unread.current >= 4) unread.current = 0;
        }
        if (!seen) return null;
        return await handle(seen, manual);
      } finally {
        busy.current = false;
      }
    },
    [handle]
  );

  useEffect(() => {
    if (!enabled) {
      setPhase('off');
      setQuad(null);
      setSeenName(null);
      return;
    }
    let alive = true;
    setPhase('searching');
    (async () => {
      while (alive) {
        await once(false);
        await new Promise((r) => setTimeout(r, 40));
      }
    })();
    return () => {
      alive = false;
    };
  }, [enabled]);

  /** read right now (sharp photo) and add even if it's the same card again */
  const scanNow = useCallback(() => once(true), [once]);

  /** what the foil detector thinks of the card in view, e.g. "Reverse holo · 82%" */
  const foilLabel = foilSeen?.finish ? `${FINISH_LABEL[foilSeen.finish]} · ${Math.round(foilSeen.confidence * 100)}%` : foilSeen && foilSeen.frames < 6 ? 'tilt for foil…' : null;
  return { phase, progress: PROGRESS[phase], lastMs, scanNow, quad, hint, seenName, game, foil: foilSeen, foilLabel };
}
