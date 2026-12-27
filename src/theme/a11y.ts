// The system's "Reduce Transparency" and "Increase Contrast" switches (iOS), read once and kept up to date.
// Glass must have a solid fallback for both (HIG, Materials): GlassFill reads these. The system blur (expo-blur) and
// real Liquid Glass already fall back on their own; the self-drawn refraction (Skia lens) does not, so it is told here.
import { useSyncExternalStore } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

let state = { reduceTransparency: false, moreContrast: false };
const subs = new Set<() => void>();
const set = (patch: Partial<typeof state>) => {
  const next = { ...state, ...patch };
  if (next.reduceTransparency === state.reduceTransparency && next.moreContrast === state.moreContrast) return;
  state = next;
  subs.forEach((f) => f());
};
let started = false;
function start() {
  if (started || Platform.OS !== 'ios') return; // both are iOS settings; Android has no equivalent API here
  started = true;
  AccessibilityInfo.isReduceTransparencyEnabled().then((v) => set({ reduceTransparency: v })).catch(() => {});
  AccessibilityInfo.isDarkerSystemColorsEnabled?.().then((v) => set({ moreContrast: v })).catch(() => {});
  // app-lifetime listeners (one each), never removed
  AccessibilityInfo.addEventListener('reduceTransparencyChanged', (v) => set({ reduceTransparency: v }));
  AccessibilityInfo.addEventListener('darkerSystemColorsChanged', (v) => set({ moreContrast: v }));
}
const subscribe = (f: () => void) => {
  start();
  subs.add(f);
  return () => subs.delete(f);
};
export function useGlassA11y() {
  return useSyncExternalStore(subscribe, () => state);
}
