// Keeps the phone upright while someone asks for it (a player look with no sideways layout, the system's photo picker).
// Several can ask at once: the phone turns freely again when the last one lets go.
import { Platform } from 'react-native';

const held = new Set<string>();
function apply() {
  if (Platform.OS === 'web') return Promise.resolve();
  const SO = require('expo-screen-orientation') as typeof import('expo-screen-orientation');
  return SO.lockAsync(held.size ? SO.OrientationLock.PORTRAIT_UP : SO.OrientationLock.DEFAULT).catch(() => {});
}
export function keepUpright(who: string) {
  held.add(who);
  return apply();
}
export function letTurn(who: string) {
  if (held.delete(who)) apply();
}
