// The app's Text and TextInput (11/12). Every screen imports them from here instead of react-native, so a style can
// set the typeface of the whole app in one place: Dot uses a dot-matrix face, Material uses Google Sans Flex, Glass and
// Pop pass straight through to the system font. A custom family has one file per weight, so the weight asked for in
// the style picks the file and fontWeight itself is reset (a bold weight on a custom family falls back to the system
// font on Android). Text that already names a family (Pop display titles, icon fonts) is left alone.
import React, { useSyncExternalStore } from 'react';
import { Animated as RNAnimated, StyleSheet, Text as RNText, TextInput as RNTextInput, type TextProps, type TextStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { skinMode } from '../theme/skin';
import { fontEpoch, fontsLoaded } from '../theme/fonts';

// Handjet is drawn small and narrow for its size: Dot text is set a step larger so it reads like the system font did
const DOT_SCALE = 1.18;

function face(style: TextProps['style'], children?: unknown): TextStyle | null {
  const id = skinMode.id;
  if (id === 'minimal') return Number((StyleSheet.flatten(style) as TextStyle | undefined)?.fontWeight) >= 700 ? { fontWeight: '600' } : null; // nothing heavier than semibold
  if (!id || id === 'haze' || !fontsLoaded()) return null; // Haze and Minimal: the phone's own font
  const f = (StyleSheet.flatten(style) ?? {}) as TextStyle;
  if (f.fontFamily) return null;
  // a lone symbol (▶ ••• ✓): the custom faces have no such glyph and iOS would swap in the colour emoji
  if (typeof children === 'string' && !/[0-9A-Za-z\u00C0-\u1EF9]/.test(children)) return null;
  const w = f.fontWeight === 'bold' ? 700 : f.fontWeight === 'normal' || f.fontWeight == null ? 400 : Number(f.fontWeight) || 400;
  if (id === 'dot') {
    const size = (f.fontSize ?? 14) * DOT_SCALE;
    return { fontFamily: w >= 600 ? 'ZyxDot-Bold' : 'ZyxDot-Regular', fontWeight: 'normal', fontSize: size, lineHeight: f.lineHeight != null ? Math.max(f.lineHeight, size * 1.12) : undefined, letterSpacing: 0.2 };
  }
  // Cartoon: Nunito, chunky — Black for what the screens ask as bold, Bold for the rest
  if (id === 'cartoon') return { fontFamily: w >= 600 ? 'ZyxToon-Black' : 'ZyxToon-Bold', fontWeight: 'normal' };
  // Material sets type light: what the screens ask for as bold (700–900) is Medium here, the rest Regular
  return { fontFamily: w >= 600 ? 'ZyxMat-Medium' : 'ZyxMat-Regular', fontWeight: 'normal' };
}

export function Text(props: React.ComponentProps<typeof RNText>) {
  useSyncExternalStore(fontEpoch.subscribe, fontEpoch.get);
  const extra = face(props.style, props.children);
  return extra ? <RNText {...props} style={[props.style, extra]} /> : <RNText {...props} />;
}
// so `useRef<Text>` and `typeof Text` in the screens keep meaning the native text
export type Text = React.ComponentRef<typeof RNText>;

export function TextInput(props: React.ComponentProps<typeof RNTextInput>) {
  useSyncExternalStore(fontEpoch.subscribe, fontEpoch.get);
  const extra = face(props.style, props.children);
  return extra ? <RNTextInput {...props} style={[props.style, extra]} /> : <RNTextInput {...props} />;
}
export type TextInput = React.ComponentRef<typeof RNTextInput>;

// Animated text (entering animations, animated styles) with the same typeface rule
export const AText = Animated.createAnimatedComponent(Text);
// the same for React Native's own Animated (lyrics)
export const KText = RNAnimated.createAnimatedComponent(Text);
