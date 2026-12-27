// Turns refraction off by itself on a phone that keeps stuttering (07/12, Tyson: "a switch to turn refraction off for
// weak phones"). No library tells the app how strong the phone is, so it watches the app's own stutter log instead:
// on Android, 20 stalls of 250 ms or more within one minute of use while refraction is on → refraction goes off once,
// with a toast pointing to the switch in Theme Studio. It only ever decides once per install: if the user turns
// refraction back on, it stays on.
import { Platform } from 'react-native';
import { kvGet, kvSet } from '../../data/db';

const KEY = 'zyx.lensAuto'; // 'off' once decided
const WINDOW_MS = 60_000;
const LIMIT = 20;
const MIN_MS = 250;

let handler: (() => void) | null = null;
let lensOn = false;
let hits: number[] = [];
let decided: boolean | null = null;

// ThemeProvider: what to do when the phone is too slow, and whether refraction is on right now
export function setAutoLensHandler(fn: (() => void) | null) {
  handler = fn;
}
export function setAutoLensState(on: boolean) {
  lensOn = on;
  if (!on) hits = [];
}

// applog: every 'jank' line goes through here (cheap: a regex and an array of at most LIMIT numbers)
export function noteJank(msg: string, bg: boolean) {
  if (Platform.OS !== 'android' || bg || !lensOn || !handler) return;
  if (decided === null) {
    try {
      decided = kvGet<string>(KEY) === 'off';
    } catch {
      decided = false;
    }
  }
  if (decided) return;
  const ms = Number(/(\d+)ms/.exec(msg)?.[1] ?? 0);
  if (ms < MIN_MS || ms > 10_000) return; // longer than 10 s = the app was paused, not a stutter
  const now = Date.now();
  hits.push(now);
  while (hits.length && now - hits[0] > WINDOW_MS) hits.shift();
  if (hits.length < LIMIT) return;
  decided = true;
  hits = [];
  try {
    kvSet(KEY, 'off');
  } catch {}
  handler();
}
