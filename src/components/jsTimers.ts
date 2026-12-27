// Waking the timers of the JavaScript thread (23/12).
// On iPhone, setTimeout and requestAnimationFrame on the JavaScript thread now and then stop firing although the thread is
// free: they run off a screen beat of their own, and it sleeps until something else reaches the thread. The owner's log of
// 23/12: Library to Home stood still for 640-905 ms, and every one of those waits ended exactly on the player's half-second
// time report. With the music off it could last longer (21/11: a player that stood still for 11 seconds).
// Anything sent from the UI thread also wakes it, so JankMonitor's frame counter watches the beat below and sends wakeTimers.
// Movements must not wait on those timers at all: start them on the UI thread (App.tsx TabStage, nav/SwipeBack.tsx).
import { makeMutable } from 'react-native-reanimated';
import { log } from '../data/applog';

export const TIMER = {
  tick: makeMutable(0), // counted up by a JavaScript timer, every 250 ms
  seen: makeMutable(0),
  seenAt: makeMutable(0),
  sentAt: makeMutable(0),
};
let lastTick = Date.now();
let told = 0;
export function timerTick() {
  lastTick = Date.now();
  TIMER.tick.value = lastTick;
}
// sent = when the UI thread asked. Reached at once with a late timer = the thread was free and the timers slept
export function wakeTimers(sent: number) {
  const now = Date.now();
  const late = now - lastTick;
  const free = now - sent < 30;
  setTimeout(() => {
    if (late > 320 && free && Date.now() - told > 5000) {
      told = Date.now();
      log('jank', `JavaScript timers slept ${late} ms with the thread free, woken from the UI thread · src/components/jsTimers.ts`);
    }
  }, 1);
}
