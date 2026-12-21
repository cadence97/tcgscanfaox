import { createAudioPlayer, setAudioModeAsync, AudioPlayer } from 'expo-audio';
import { useStore } from '../store';
import { DropTier } from '../types';

/**
 * TCGScanFaox's sound effects. All original, synthesised for the app (see
 * tools/make-sfx.py), ~110 KB in total. Mixes with your music instead of
 * pausing it, and stays quiet when the phone is on silent.
 */
const FILES = {
  scan: require('../../assets/sfx/scan.mp3'),
  reveal: require('../../assets/sfx/reveal.mp3'),
  rare: require('../../assets/sfx/rare.mp3'),
  epic: require('../../assets/sfx/epic.mp3'),
  legendary: require('../../assets/sfx/legendary.mp3'),
  jackpot: require('../../assets/sfx/jackpot.mp3'),
  quest: require('../../assets/sfx/quest.mp3'),
  mana: require('../../assets/sfx/mana.mp3'),
  tap: require('../../assets/sfx/tap.mp3'),
};
export type Sfx = keyof typeof FILES;

const players: Partial<Record<Sfx, AudioPlayer>> = {};
let ready = false;

export function initSfx() {
  if (ready) return;
  ready = true;
  setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers', shouldPlayInBackground: false }).catch(() => {});
  // the tiny ones load right away so the first scan isn't silent
  (['scan', 'reveal', 'rare', 'tap'] as Sfx[]).forEach(get);
}

function get(name: Sfx) {
  if (!players[name]) {
    try {
      players[name] = createAudioPlayer(FILES[name]);
    } catch {}
  }
  return players[name];
}

export function play(name: Sfx, opts: { ui?: boolean } = {}) {
  const s = useStore.getState().settings;
  if (!s.sound || (opts.ui && !s.uiSounds)) return;
  const p = get(name);
  if (!p) return;
  try {
    p.volume = s.soundVolume * (name === 'tap' ? 0.6 : 1);
    p.seekTo(0);
    p.play();
  } catch {}
}

/** The sound that goes with what a scan turned up. */
export const dropSound = (tier: DropTier): Sfx => (tier === 'bulk' ? 'reveal' : tier);
