// Loading placeholders in the shape of what is coming (polish pass 08/12): where a screen's layout is known, show its
// outline breathing softly instead of a spinner in the middle of nothing — the content then lands in place without a
// jump. One pulse for a whole group (a single shared value), off with Reduce Motion.
import React, { useEffect } from 'react';
import { View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useStill } from '../nav/motion';
import { useTheme } from '../theme/ThemeProvider';

// Wrap a group of <Bone>s: they fade between 100 % and 55 % together
export function Pulse({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const reduced = useReducedMotion();
  const v = useSharedValue(1);
  const still = useStill();
  useEffect(() => {
    if (reduced || still) return;
    v.set(1);
    v.set(withRepeat(withTiming(0.55, { duration: 700, easing: Easing.inOut(Easing.quad) }), -1, true));
    return () => cancelAnimation(v);
  }, [reduced, still]); // eslint-disable-line react-hooks/exhaustive-deps
  const st = useAnimatedStyle(() => ({ opacity: v.get() }));
  return (
    <Animated.View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[style, st]}>
      {children}
    </Animated.View>
  );
}

// One grey block. On glass themes the palette's skeleton colour is see-through, so it sits well over any background
export function Bone({ w, h, r = 8, style }: { w: DimensionValue; h: number; r?: number; style?: StyleProp<ViewStyle> }) {
  const { theme } = useTheme();
  return <View style={[{ width: w, height: h, borderRadius: r, borderCurve: 'continuous', backgroundColor: theme.colors.skeleton }, style]} />;
}

// A list of rows: picture, two lines, optional trailing bit — the shape of song rows, rooms and notifications
export function RowBones({ count = 4, rowH = 66, art = 50, round = false, trailing = false }: { count?: number; rowH?: number; art?: number; round?: boolean; trailing?: boolean }) {
  return (
    <Pulse>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={{ height: rowH, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Bone w={art} h={art} r={round ? art / 2 : 12} />
          <View style={{ flex: 1, gap: 8 }}>
            <Bone w={`${62 - i * 7}%`} h={13} r={6} />
            <Bone w={`${40 - i * 4}%`} h={11} r={5} />
          </View>
          {trailing && <Bone w={34} h={13} r={6} />}
        </View>
      ))}
    </Pulse>
  );
}
