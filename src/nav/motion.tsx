// Android: what is lighter while a tab or a page slides (23/12; the idea is common in native Android music players).
//  - MotionCache: the moving screen is drawn once into a picture on the GPU, and only the picture moves
//  - useStill: small looping effects hold still while something slides (each of their frames would make that picture be
//    drawn again, which costs more than no picture at all), and on every phone while the open player covers them
// iOS keeps its own way of moving: Core Animation already moves finished layers.
import React, { useSyncExternalStore } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { cancelAnimation, Easing, withRepeat, withSequence, withTiming, type SharedValue } from 'react-native-reanimated';
import { useAmbientOff } from '../components/playerStage';

const ANDROID = Platform.OS === 'android';
type Who = 'tab' | 'page';
const on: Record<Who, boolean> = { tab: false, page: false };
const subs = new Set<() => void>();
export function setSliding(who: Who, v: boolean) {
  if (!ANDROID || on[who] === v) return;
  on[who] = v;
  subs.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  subs.add(l);
  return () => {
    subs.delete(l);
  };
};
export const usePageSliding = () => useSyncExternalStore(subscribe, () => on.page);
const useSliding = () => useSyncExternalStore(subscribe, () => on.page || on.tab);

// true = a decorative loop should hold still now
export function useStill() {
  const covered = useAmbientOff();
  return useSliding() || covered;
}

// A 0 → 1 loop that goes on from where it stands, so stopping and starting it again does not make it jump
export function runLoop(v: SharedValue<number>, period: number, start = 0) {
  'worklet';
  cancelAnimation(v);
  const left = Math.max(0, Math.min(1, start + 1 - v.value));
  v.value = withSequence(
    withTiming(start + 1, { duration: period * left, easing: Easing.linear }),
    withTiming(start, { duration: 0 }),
    withRepeat(withTiming(start + 1, { duration: period, easing: Easing.linear }), -1, false)
  );
}

// The view is always there (never flattened away), so switching the picture on and off does not rebuild anything
export function MotionCache({ active, children }: { active: boolean; children: React.ReactNode }) {
  if (!ANDROID) return <>{children}</>;
  return (
    <View collapsable={false} pointerEvents="box-none" renderToHardwareTextureAndroid={active} style={StyleSheet.absoluteFill}>
      {children}
    </View>
  );
}
