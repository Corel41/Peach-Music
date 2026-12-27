// Dot's one red dot (11/12): the style is black and white, and a single red dot marks what is "on" — the tab you are
// in, the song that is playing. Draws nothing in the other styles. Place it inside a positioned parent.
import React from 'react';
import { View, type ViewStyle } from 'react-native';
import { skinMode } from '../../theme/skin';

export const DOT_RED = () => (skinMode.dark ? '#FF453A' : '#D42E24');

export function DotMark({ on, size = 5, style }: { on: boolean; size?: number; style?: ViewStyle }) {
  if (skinMode.id !== 'dot' || !on) return null;
  return <View pointerEvents="none" style={[{ position: 'absolute', width: size, height: size, borderRadius: size / 2, backgroundColor: DOT_RED() }, style]} />;
}
