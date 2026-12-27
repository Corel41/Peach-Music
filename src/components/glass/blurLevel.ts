// How strong the live blur is on this phone (23/12, Android 12+; the Default style is the one that has it there).
//   high  blurred at a quarter of the screen's size    low  at an eighth, softer and lighter    off  a nearly solid sheet
// 'auto' starts high and looks at how many frames are lost while tabs, pages and the dock move with the blur on screen.
// Above the limit it steps down once, measures again, and only keeps a step that really helped: when the frames are lost
// to something else the blur comes back. Decided once per install; a level picked by hand in Appearance always wins.
// Kept on the phone and out of the theme backup, because it describes the phone and not the user's taste.
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { kvGet, kvSet } from '../../data/db';

export type BlurLevel = 'high' | 'low' | 'off';
export type BlurPick = 'auto' | BlurLevel;
export const BLUR_PICKS = ['auto', 'high', 'low', 'off'] as const;
export const HAS_LIVE_BLUR = Platform.OS === 'android' && Number(Platform.Version) >= 31;
export const BLUR_REDUCTION: Record<Exclude<BlurLevel, 'off'>, number> = { high: 4, low: 8 };

const KEY = 'zyx.blurLevel';
const LIMIT = 0.2; // share of frames lost that reads as stutter
const HELPED = 0.75; // a step down stays only if the share falls to this much of what it was
const MIN_MOTIONS = 6;
const MIN_FRAMES = 240;
const WARM_MS = 30_000; // the first seconds of the app are loading, not the blur

export type BlurAuto = { level: BlurLevel; done: boolean; first?: number; low?: number };
type Saved = { pick: BlurPick; auto: BlurAuto };
const FRESH: BlurAuto = { level: 'high', done: false };

// One finished measurement at the level in use → what to do next (pure, tested on its own)
export function nextBlur(a: BlurAuto, lost: number): BlurAuto {
  if (a.level === 'high') return lost > LIMIT ? { level: 'low', done: false, first: lost } : { level: 'high', done: true };
  const first = a.first ?? 1;
  if (a.level === 'low') {
    if (lost <= LIMIT) return { ...a, low: lost, done: true };
    return { level: 'off', done: false, first, low: lost };
  }
  if (lost <= (a.low ?? first) * HELPED) return { ...a, done: true };
  if ((a.low ?? 1) <= first * HELPED) return { ...a, level: 'low', done: true };
  return { ...a, level: 'high', done: true };
}

let cur: Saved | null = null;
const subs = new Set<() => void>();
function load(): Saved {
  if (cur) return cur;
  let s: Partial<Saved> | null = null;
  try {
    s = kvGet<Partial<Saved>>(KEY);
  } catch {}
  cur = {
    pick: s?.pick && (BLUR_PICKS as readonly string[]).includes(s.pick) ? s.pick : 'auto',
    auto: s?.auto && ['high', 'low', 'off'].includes(s.auto.level) ? s.auto : FRESH,
  };
  return cur;
}
function save(next: Saved) {
  cur = next;
  try {
    kvSet(KEY, next);
  } catch {}
  motions = frames = dropped = 0;
  subs.forEach((l) => l());
}
const levelOf = (s: Saved): BlurLevel => (s.pick === 'auto' ? s.auto.level : s.pick);
const subscribe = (l: () => void) => {
  subs.add(l);
  return () => {
    subs.delete(l);
  };
};
export const useBlurLevel = (): BlurLevel => useSyncExternalStore(subscribe, () => (HAS_LIVE_BLUR ? levelOf(load()) : 'high'));
export const useBlurPick = (): BlurPick => useSyncExternalStore(subscribe, () => load().pick);
export function setBlurPick(pick: BlurPick) {
  // back to auto = measure again from the start
  save({ pick, auto: pick === 'auto' ? FRESH : load().auto });
}

// ---- Measuring. The frosted dock says when it is on screen; JankMonitor hands over every finished movement
let live = 0;
export function countLiveBlur(d: 1 | -1) {
  live += d;
}
let motions = 0;
let frames = 0;
let dropped = 0;
const born = Date.now();
const MEASURED = ['đổi tab', 'open page', 'vuốt quay lại', 'thu dock', 'mở dock'];
export function noteBlurMotion(label: string, f: number, d: number): string | null {
  if (!HAS_LIVE_BLUR || live <= 0 || f < 10 || Date.now() - born < WARM_MS || !MEASURED.includes(label)) return null;
  const s = load();
  if (s.pick !== 'auto' || s.auto.done) return null;
  motions++;
  frames += f;
  dropped += d;
  if (motions < MIN_MOTIONS || frames < MIN_FRAMES) return null;
  const lost = dropped / (frames + dropped);
  const next = nextBlur(s.auto, lost);
  const line = `auto blur: ${Math.round(lost * 100)}% of frames lost over ${motions} movements at ${s.auto.level} → ${next.level}${next.done ? ', decided' : ', measuring again'} · src/components/glass/blurLevel.ts`;
  save({ pick: 'auto', auto: next });
  if (next.done && next.level !== 'high') {
    try {
      (require('../toastBridge') as typeof import('../toastBridge')).showToast('studio.blurAutoLow');
    } catch {}
  }
  return line;
}
