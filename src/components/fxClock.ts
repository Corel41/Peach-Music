// One looping clock (0 → 1, linear) for small decorative effects, on the UI thread. It stops while the tab it sits in
// is hidden (TabFadeCtx) or the player covers it, goes on from where it stood, and never runs when `live` is false (Reduce Motion, or a place that wants the still picture).
import { useContext, useEffect } from 'react';
import { cancelAnimation, useAnimatedReaction, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { runLoop, useStill } from '../nav/motion';
import { TabFadeCtx } from './tabFade';

export function useFxClock(period: number, wanted: boolean): SharedValue<number> {
  const live = !useStill() && wanted;
  const c = useSharedValue(0);
  const fade = useContext(TabFadeCtx);
  const run = (on: boolean) => {
    'worklet';
    cancelAnimation(c);
    if (on) runLoop(c, period);
  };
  useAnimatedReaction(
    () => (fade ? (fade.value >= 0.99 ? 1 : fade.value <= 0.01 ? 0 : -1) : 1),
    (s, was) => {
      if (was === null || s === was || s === -1 || !live) return;
      run(s === 1);
    }
  );
  useEffect(() => {
    run(live && (fade ? fade.value >= 0.99 : true));
    return () => run(false);
  }, [live]); // eslint-disable-line react-hooks/exhaustive-deps
  return c;
}
