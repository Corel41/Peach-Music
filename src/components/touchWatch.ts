// Which windows are up, and do touches reach the app after it comes back (23/12).
// Reported on iPhone: now and then, after leaving the app with music on and coming back, nothing answers to touch until the
// app is closed. The log had no line about touches, so it could not say what was in the way. When the app is left again
// (closing it from the app switcher leaves it first) one line now tells it:
//   0 touches received   -> something native sits on top: a window iOS never removed, or iOS holds the touches
//   touches, 0 buttons   -> they arrive but a layer of ours, or the touch system in JavaScript, swallows them
// ("on buttons" counts Tap.tsx only: the dock and lists that scroll read touches their own way)
//   begun ≠ ended        -> a touch was cut off by leaving the app and never closed
import { AppState, Dimensions } from 'react-native';
import { getLogContext, log } from '../data/applog';

const up = new Map<number, string>();
let nextId = 1;
export function windowUp(name: string) {
  const id = nextId++;
  up.set(id, name);
  return () => void up.delete(id);
}
export const windowsUp = () => [...up.values()];

// Runs `then` once the window called `name` has left the screen (at the latest after 1.2 s). iOS stacks a system sheet on
// top of the window that is up; closing that window afterwards closes the SHEET and leaves the see-through window behind,
// and it takes every touch in the app. So a system sheet must wait for the window to be gone
export function afterWindow(name: string, then: () => void) {
  const from = Date.now();
  const look = () => {
    if (windowsUp().includes(name) && Date.now() - from < 1200) return void setTimeout(look, 40);
    setTimeout(then, 120); // its removal has been sent to iOS; give it time to happen
  };
  look();
}

let begun = 0;
let ended = 0;
let pressed = 0;
let first = '';
let firstAt = 0;
const down = new Map<string, { x: number; y: number }>(); // the fingers on the screen now, where each came down
let since = Date.now();
export const touchPressed = () => void pressed++;
type Point = { pageX: number; pageY: number; identifier?: number | string };
type Touch = { nativeEvent: Point & { changedTouches?: ArrayLike<Point> } };
const changed = (e: Touch): Point[] => {
  const l = e.nativeEvent.changedTouches;
  return l && l.length ? Array.from(l) : [e.nativeEvent];
};
const lift = (e: Touch) => {
  ended++;
  for (const p of changed(e)) down.delete(String(p.identifier));
};
export const rootTouch = {
  onTouchStart: (e: Touch) => {
    begun++;
    for (const { pageX: x, pageY: y, identifier } of changed(e)) {
      down.set(String(identifier), { x: Math.round(x), y: Math.round(y) });
      if (!first && x >= 0) {
        first = `${Math.round(x)},${Math.round(y)}`;
        firstAt = Date.now() - since;
      }
    }
  },
  onTouchEnd: lift,
  onTouchCancel: lift,
};

// Runs `then` at once, unless a finger is on the home bar or the app is being left: then once that is over.
// The freeze of 23/12 13:38 (the first one with touches in the log: 0 received in 6.2 s and again in 2.1 s, drawing and
// JavaScript both free): a page was closed by a swipe, and its views were taken off the screen while the finger was already
// swiping up to leave the app, 40 ms before iOS took that touch over. Not proven to be the cause; taking views away
// under a finger that iOS is about to claim is what this avoids
const HOME_BAR = 44; // points above the bottom edge where the swipe to leave the app starts
const onHomeBar = () => {
  const h = Dimensions.get('window').height;
  for (const f of down.values()) if (f.y > h - HOME_BAR) return true;
  return false;
};
export function whenHandsOff(name: string, then: () => void) {
  if (AppState.currentState === 'active' && !onHomeBar()) return then();
  let held = 0; // how long it has waited with the app in front
  const look = () => {
    const front = AppState.currentState === 'active';
    if (front) held += 50;
    if ((front && !onHomeBar()) || held > 1500) {
      log('ui', `${name} waited until the finger left the home bar · src/components/touchWatch.ts`);
      return then();
    }
    setTimeout(look, 50);
  };
  setTimeout(look, 50);
}

let here = AppState.currentState === 'active';
AppState.addEventListener('change', (st) => {
  if (st === 'active') {
    if (here) return;
    here = true;
    since = Date.now();
    const open = begun - ended;
    begun = ended = pressed = 0;
    first = '';
    down.clear();
    const w = windowsUp();
    if (w.length || open > 0) log('ui', `back in the app: windows up: ${w.join(', ') || 'none'}${open > 0 ? ` · ${open} touch(es) never ended` : ''} · src/components/touchWatch.ts`);
  } else if (here) {
    here = false;
    log('ui', `touches while open ${((Date.now() - since) / 1000).toFixed(1)}s: ${begun} received (${ended} ended), ${pressed} on buttons${first ? `, first at ${first} after ${(firstAt / 1000).toFixed(1)}s` : ''}${down.size ? `, still down from ${[...down.values()].map((f) => `${f.x},${f.y}`).join(' and ')}` : ''} · windows up: ${windowsUp().join(', ') || 'none'} · ${getLogContext()} · src/components/touchWatch.ts`);
  }
});
