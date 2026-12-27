// Tap — the one press feel for the whole app (05/12). Same spring as the dock squish (stiffness 600, damping 28):
// the answer starts the moment the finger lands (press-in), not when it lifts.
//
//   kind 'button'  Pop: the face slides down onto its hard shadow while the shadow stays still (like a key).
//                  Glass: shrinks to 0.94.
//   kind 'card'    Pop: same slide. Glass: shrinks to 0.98 (big things move less).
//   kind 'row'     list rows: no movement, only a soft ink highlight fades in behind the content.
//
// shadow 'self'  the Pop hard shadow belongs to this view (like PopButton): Tap draws and animates it.
// shadow 'fill'  a GlassFill inside draws the shadow: pass the `press` value given to children into <GlassFill press={p}>.
// shadow 'none'  nothing to sink onto: Pop falls back to the glass shrink.
//
// A very quick tap still shows a full press (the face reaches the bottom before it comes back).
// Reduced motion: no movement, the soft highlight instead (never touches opacity, so disabled looks stay). Haptics fire on commit (onPress), never on press-in.
// Everything runs on the UI thread; the press never re-renders React.
import React from 'react';
import { PressScaleCtx, TOON_SINK } from './pressScale';
import { Pressable, StyleSheet, type PressableProps, type StyleProp, View, type ViewStyle } from 'react-native';
import { hapticPress, hapticSnap, hapticTick } from './haptics';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { popMode } from '../theme/pop';
import { GlassFill, hasIosDockGlass, popShadowOffset } from './Glass';
import { useTheme } from '../theme/ThemeProvider';
import { touchPressed } from './touchWatch';
import { skinMode } from '../theme/skin';

// Glass for all (19/12, Tyson: "cards and buttons are all glass, coloured buttons too"): a button that paints a surface
// (a background colour or an outline) gets a glass face instead. Neutral surfaces become plain glass; a colourful one
// (the accent Play, Follow...) becomes glass tinted with its colour. Rows and buttons that paint nothing stay as they are.
function parseColor(c: unknown): { r: number; g: number; b: number; a: number } | null {
  if (typeof c !== 'string') return null;
  const s = c.trim().toLowerCase();
  if (s === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  let m = /^#([0-9a-f]{3,8})$/.exec(s);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = h.split('').map((x) => x + x).join('');
    const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
    return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) / 255 : 1 };
  }
  m = /^rgba?\(([^)]+)\)$/.exec(s);
  if (m) {
    const p = m[1].split(',').map((x) => parseFloat(x));
    return { r: p[0] || 0, g: p[1] || 0, b: p[2] || 0, a: p.length > 3 ? p[3] : 1 };
  }
  return null;
}
// saturation of a colour (0 grey … 1 pure colour), HSL style
function colourful(c: { r: number; g: number; b: number }) {
  const mx = Math.max(c.r, c.g, c.b) / 255;
  const mn = Math.min(c.r, c.g, c.b) / 255;
  const l = (mx + mn) / 2;
  if (mx === mn) return 0;
  return (mx - mn) / (1 - Math.abs(2 * l - 1));
}

export const SQUISH = { stiffness: 600, damping: 28, mass: 1 };
// Cartoon (22/12, Tyson): a button goes straight down onto its thick edge and comes straight back up. No squash, no
// overshoot (a springy version looked like jelly)
const DOWN = { duration: 55, easing: Easing.out(Easing.quad) };
const RISE = { duration: 130, easing: Easing.out(Easing.cubic) };
const APressable = Animated.createAnimatedComponent(Pressable);

export type TapKind = 'button' | 'card' | 'row';
export type TapHaptic = 'select' | 'light' | 'medium';

// One haptic helper for the app (haptics.ts: lazy, never throws)
export function haptic(kind: TapHaptic) {
  if (kind === 'select') hapticTick();
  else if (kind === 'light') hapticSnap();
  else hapticPress();
}

type Props = Omit<PressableProps, 'style' | 'children'> & {
  kind?: TapKind;
  radius?: number;
  shadow?: 'self' | 'fill' | 'none';
  haptic?: TapHaptic | false;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode | ((press: SharedValue<number>) => React.ReactNode);
  ref?: React.Ref<React.ComponentRef<typeof View>>; // React 19: a plain prop, e.g. for measureInWindow
  // Pop boxes that keep their own shadow size / colour (player buttons, song rows): these replace the theme's values
  popOffset?: number;
  popColor?: string;
};

export function Tap({ kind = 'button', radius = 14, shadow = 'none', haptic: hk = false, style, children, onPressIn, onPressOut, onPress, disabled, ref, popOffset, popColor, ...rest }: Props) {
  const reduced = useReducedMotion();
  const p = useSharedValue(0);
  const pop = popMode.on;
  const o = shadow === 'none' ? 0 : popOffset != null ? popOffset : pop && popMode.offset ? popShadowOffset(radius) : 0;
  const sink = kind !== 'row' && o > 0; // Pop with a hard shadow: slide onto it
  const ownShadow = sink && shadow === 'self';
  const toon = skinMode.id === 'cartoon' && kind !== 'row';
  const straight = toon;
  const shrink = toon ? 0 : kind === 'button' ? 0.06 : kind === 'card' ? 0.02 : 0;
  const shadowColor = popColor ?? popMode.shadow;

  const animated = useAnimatedStyle(() => {
    const v = p.get();
    if (reduced) return {}; // reduced motion: only the highlight below
    if (sink) {
      const d = o * v;
      return ownShadow
        ? { transform: [{ translateX: d }, { translateY: d }], boxShadow: `${o - d}px ${o - d}px 0px ${shadowColor}` }
        : { transform: [{ translateX: d }, { translateY: d }] };
    }
    if (toon) return { transform: [{ translateY: TOON_SINK * v }] };
    if (shrink) return { transform: [{ scale: 1 - shrink * v }] };
    return {};
  });
  const highlight = useAnimatedStyle(() => ({ opacity: p.get() }));
  // ---- Glass for all: does this button paint a surface that becomes glass?
  const { theme } = useTheme();
  const allGlass = theme.glass.material === 'all' && theme.style === 'glass' && !skinMode.id && !pop && kind !== 'row';
  let face: { radius: number; tint?: string } | null = null;
  if (allGlass) {
    const f = (StyleSheet.flatten(style) ?? {}) as ViewStyle;
    const bg = parseColor(f.backgroundColor);
    const painted = !!bg && bg.a > 0.04;
    const outlined = (Number(f.borderWidth) || 0) > 0;
    if (painted || outlined) {
      const tint = painted && bg && bg.a > 0.5 && colourful(bg) > 0.35 ? String(f.backgroundColor) : undefined;
      face = { radius: typeof f.borderRadius === 'number' ? f.borderRadius : radius, tint };
    }
  }
  const pressScale = React.useMemo(() => ({ v: p, shrink: reduced || sink ? 0 : shrink, sink: toon && !reduced }), [p, reduced, sink, shrink, toon]);

  return (
    <APressable
      // An animated style leaves its last values on the native view when a key stops being returned: after switching
      // Pop → glass the Pop hard shadow (boxShadow) stayed on every button (Home bento, 05/12). Remount when the press look changes
      key={sink ? `sink${o}` : 'plain'}
      ref={ref}
      accessibilityRole="button"
      disabled={disabled}
      // Rows sit in scrolling lists: wait a moment before lighting up, so a finger that starts a scroll on a row
      // doesn't light it (the scroll takes the touch before the delay ends). iOS lists do the same (07/12)
      unstable_pressDelay={kind === 'row' ? 110 : undefined}
      onPressIn={(e) => {
        touchPressed();
        p.set(reduced ? withTiming(1, { duration: 90 }) : straight ? withTiming(1, DOWN) : withSpring(1, SQUISH));
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        // a quick tap must still read as a press: finish going down, then spring back
        const now = p.get();
        p.set(reduced ? withTiming(0, { duration: 140 }) : straight ? (now < 0.9 ? withSequence(withTiming(1, DOWN), withTiming(0, RISE)) : withTiming(0, RISE)) : now < 0.6 ? withSequence(withTiming(1, { duration: 70 }), withSpring(0, SQUISH)) : withSpring(0, SQUISH));
        onPressOut?.(e);
      }}
      onPress={(e) => {
        if (hk) haptic(hk);
        onPress?.(e);
      }}
      style={[ownShadow ? { boxShadow: `${o}px ${o}px 0px ${shadowColor}` } : null, style, face ? { backgroundColor: 'transparent', borderWidth: 0 } : null, animated]}
      {...rest}
    >
      {face && <GlassFill radius={face.radius} solid={0.5} tint={face.tint} lens={hasIosDockGlass} />}
      {/* Android / older iOS: no Apple tint, so a coloured button's colour is laid over its ColorOS glass */}
      {face?.tint && !hasIosDockGlass && <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: face.radius, backgroundColor: face.tint, opacity: 0.55 }]} />}
      {(kind === 'row' || reduced) && <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, backgroundColor: pop ? 'rgba(17,17,17,0.07)' : 'rgba(127,127,127,0.14)' }, highlight]} />}
      <PressScaleCtx.Provider value={pressScale}>{typeof children === 'function' ? children(p) : children}</PressScaleCtx.Provider>
    </APressable>
  );
}
