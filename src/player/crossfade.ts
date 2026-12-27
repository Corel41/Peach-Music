// Crossfade between songs, in seconds (Audio mode → Crossfade; the engine is at the end of src/music/audioPlayer.ts).
// 0 = off, the default. Until 23/12 this was a switch in Settings with a fixed 6 s: whoever had it on keeps 6 s
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { log } from '../data/applog';

export const FADE_MAX = 6;
export const FADE_STEP = 0.5;
const KEY = 'zyx:crossfadeSec';
const OLD_KEY = 'zyx:crossfade'; // '1' = on
let sec = 0;
let touched = false; // picked before the saved value was read
const listeners = new Set<() => void>();
const audio = () => require('../music/audioPlayer') as typeof import('../music/audioPlayer');
const clean = (v: number) => (Number.isFinite(v) ? Math.max(0, Math.min(FADE_MAX, Math.round(v / FADE_STEP) * FADE_STEP)) : 0);

function apply(v: number) {
  sec = clean(v);
  if (Platform.OS !== 'web') audio().setCrossfadeSeconds(sec);
  listeners.forEach((l) => l());
}

Promise.all([AsyncStorage.getItem(KEY), AsyncStorage.getItem(OLD_KEY)])
  .then(([now, old]) => {
    if (touched) return;
    if (now != null) apply(Number(now));
    else if (old === '1') apply(FADE_MAX);
  })
  .catch(() => {});

export function setCrossfade(v: number) {
  if (clean(v) === sec) return;
  touched = true;
  apply(v);
  log('music', `crossfade set to ${sec}s · src/player/crossfade.ts (setCrossfade)`);
  AsyncStorage.setItem(KEY, String(sec)).catch(() => {});
}

export function useCrossfade() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => sec
  );
}
