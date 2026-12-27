// Every vibration in the app goes through here (23/12), so one switch (Settings › Playback › Haptics) turns them all off.
// Same names as expo-haptics: import this file instead of the library. Kept on this phone only, on by default.
import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Lib from 'expo-haptics';

const KEY = 'zyx:hapticsOff';
let off = false;
const listeners = new Set<() => void>();
const apply = (v: boolean) => {
  off = v;
  listeners.forEach((l) => l());
};
AsyncStorage.getItem(KEY)
  .then((v) => {
    if (v === '1') apply(true);
  })
  .catch(() => {});

export function setHaptics(on: boolean) {
  apply(!on);
  AsyncStorage.setItem(KEY, on ? '0' : '1').catch(() => {});
}
export const useHaptics = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => !off
  );

export const ImpactFeedbackStyle = Lib.ImpactFeedbackStyle;
export const NotificationFeedbackType = Lib.NotificationFeedbackType;
const run = async (f: () => Promise<void>) => {
  if (!off) await f();
};
export const selectionAsync = () => run(() => Lib.selectionAsync());
export const impactAsync = (s?: Lib.ImpactFeedbackStyle) => run(() => Lib.impactAsync(s));
export const notificationAsync = (t?: Lib.NotificationFeedbackType) => run(() => Lib.notificationAsync(t));
