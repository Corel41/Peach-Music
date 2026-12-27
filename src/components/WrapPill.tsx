// The "Wrap" bar on Home (15/12): a holographic foil bar that opens the year's Wrap (screens/WrapScreen.tsx).
// It looks the same in every style (Glass, Pop, Dot, Material): the foil is the door, and the Wrap behind it is
// always drawn in Dot. Shown in December and January, and only when this phone holds enough listening for a Wrap
// (data/db.ts wrapReady); otherwise it takes no room at all.
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { Text } from './T';
import { runLoop, useStill } from '../nav/motion';
import { hapticSnap } from './haptics';
import { useDbVersion, wrapReady } from '../data/db';
import { openWrap, wrapYear, FOIL } from '../screens/WrapScreen';
import { skinMode } from '../theme/skin';
import { SnowLayer } from './kit/ToonSnow';

const H = 54;
const INK = '#16131F';
const GREY_LIGHT = ['#D2D2D2', '#DEDEDE', '#C8C8C8', '#E4E4E4', '#D2D2D2', '#DEDEDE', '#C8C8C8'] as const;
const GREY_DARK = ['#2A2A2A', '#3A3A3A', '#242424', '#404040', '#2A2A2A', '#3A3A3A', '#242424'] as const;

function Star({ size, delay, style, ink = INK }: { size: number; delay: number; style?: any; ink?: string }) {
  const reduced = useReducedMotion();
  const v = useSharedValue(0);
  const still = useStill();
  useEffect(() => {
    if (reduced || still) return;
    const ease = Easing.inOut(Easing.ease);
    v.value = withDelay(delay, withSequence(withTiming(1, { duration: 800, easing: ease }), withRepeat(withTiming(0, { duration: 800, easing: ease }), -1, true)));
    return () => cancelAnimation(v);
  }, [reduced, still, delay, v]);
  const st = useAnimatedStyle(() => ({ opacity: 0.6 + 0.4 * v.value, transform: [{ scale: 0.7 + 0.4 * v.value }] }));
  return (
    <Animated.View style={[style, st]}>
      <Ionicons name="sparkles" size={size} color={ink} />
    </Animated.View>
  );
}

// compact: a narrow place (the left column of Home sideways) — the bar keeps its name and drops the second line
export function WrapPill({ compact }: { compact?: boolean }) {
  const year = wrapYear();
  const v = useDbVersion();
  const [ready, setReady] = useState(false);
  // one small query, after the first frames of Home; asked again when the library changes, until it says yes
  useEffect(() => {
    if (ready || year == null) return;
    const task = setTimeout(() => setReady(wrapReady(year)), 600);
    return () => clearTimeout(task);
  }, [v, ready, year]);

  const reduced = useReducedMotion();
  const [w, setW] = useState(0);
  const still = useStill();
  const foil = useSharedValue(0);
  const glint = useSharedValue(0);
  const press = useSharedValue(0);
  useEffect(() => {
    if (!ready || reduced || !w || still) return;
    runLoop(foil, 5000);
    glint.value = 0;
    glint.value = withRepeat(withSequence(withDelay(980, withTiming(1, { duration: 1120, easing: Easing.bezier(0.77, 0, 0.175, 1) })), withDelay(700, withTiming(1, { duration: 0 }))), -1, false);
    return () => {
      cancelAnimation(foil);
      cancelAnimation(glint);
    };
  }, [ready, reduced, w, still, foil, glint]);
  // the gradient is three bars wide and repeats after two: sliding it by two bars loops without a seam
  const foilStyle = useAnimatedStyle(() => ({ transform: [{ translateX: -2 * w * foil.value }] }));
  const glintStyle = useAnimatedStyle(() => ({ transform: [{ translateX: -0.35 * w + 1.5 * w * glint.value }, { skewX: '-18deg' }] }));
  const pressStyle = useAnimatedStyle(() => ({ transform: [{ scale: 1 - 0.03 * press.value }] }));
  const ref = useRef<React.ComponentRef<typeof View>>(null);

  if (!ready || year == null) return null;
  const open = () => {
    hapticSnap();
    ref.current?.measureInWindow((x, y, width, height) => openWrap({ x: x + width / 2, y: y + height / 2 }));
  };
  // Cartoon (22/12, Tyson's approved mock): a night-blue block with a few stars, a yellow sparkle tile and snow on top
  if (skinMode.id === 'cartoon') {
    return (
      <Animated.View style={[{ marginBottom: 30, marginTop: 8 }, pressStyle]}>
        <Pressable
          ref={ref}
          accessibilityRole="button"
          accessibilityLabel={`Wrap ${year}`}
          onPressIn={() => (press.value = withTiming(1, { duration: 110 }))}
          onPressOut={() => (press.value = withTiming(0, { duration: 160 }))}
          onPress={open}
          style={toon.bar}
        >
          {TOON_STARS.map(([x, y, r], i) => (
            <View key={i} pointerEvents="none" style={{ position: 'absolute', left: `${x}%`, top: `${y}%`, width: r * 2, height: r * 2, borderRadius: r, backgroundColor: 'rgba(255,255,255,0.85)' }} />
          ))}
          <View style={toon.tile}>
            <Ionicons name="sparkles" size={24} color="#7A4C00" />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={toon.title}>Wrap {year}</Text>
            {compact ? null : <Text numberOfLines={1} style={toon.sub}>Your year is ready</Text>}
          </View>
          <Ionicons name="chevron-forward" size={20} color="#C9D0EE" />
          <SnowLayer depth={1.5} />
        </Pressable>
      </Animated.View>
    );
  }
  // Minimal (23/12): the foil in greys, no glow
  const mono = skinMode.id === 'minimal';
  const ink = mono && skinMode.dark ? '#FFFFFF' : INK;
  const foilColors = mono ? (skinMode.dark ? GREY_DARK : GREY_LIGHT) : FOIL;
  return (
    <Animated.View style={[styles.wrap, !mono && styles.glow, pressStyle]}>
      <Pressable
        ref={ref}
        accessibilityRole="button"
        accessibilityLabel={`Wrap ${year}`}
        onPressIn={() => (press.value = withTiming(1, { duration: 110 }))}
        onPressOut={() => (press.value = withTiming(0, { duration: 160 }))}
        onPress={open}
        onLayout={(e) => setW(e.nativeEvent.layout.width)}
        style={[styles.bar, compact && { paddingHorizontal: 14, gap: 6 }, mono && { backgroundColor: foilColors[0] }]}
      >
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { width: w * 3 || '300%' }, foilStyle]}>
          <LinearGradient colors={foilColors} start={{ x: 0, y: 0.35 }} end={{ x: 1, y: 0.65 }} style={StyleSheet.absoluteFill} />
        </Animated.View>
        {!reduced && (
          <Animated.View pointerEvents="none" style={[styles.glint, { width: w * 0.26 }, glintStyle]}>
            <LinearGradient colors={['rgba(255,255,255,0)', mono && skinMode.dark ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.85)', 'rgba(255,255,255,0)']} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} />
          </Animated.View>
        )}
        {!mono && <View pointerEvents="none" style={styles.edge} />}
        <View pointerEvents="none" style={styles.stars}>
          <Star size={17} delay={0} ink={ink} />
          <Star size={9} delay={600} ink={ink} style={{ marginLeft: -5, marginTop: -14 }} />
        </View>
        <Text numberOfLines={1} adjustsFontSizeToFit={compact} minimumFontScale={0.75} style={[styles.title, { color: ink }, compact && { flex: 1, minWidth: 0 }]}>
          Wrap {year}
        </Text>
        {compact ? null : (
          <Text numberOfLines={1} style={[styles.sub, { color: ink }]}>
            your year is ready
          </Text>
        )}
        <Ionicons name="chevron-forward" size={18} color={ink} />
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 26, borderRadius: H / 2 },
  glow: { boxShadow: '0px 0px 0px 3px rgba(185,199,255,0.35), 0px 8px 22px rgba(160,140,255,0.45)' },
  bar: { height: H, borderRadius: H / 2, borderCurve: 'circular', overflow: 'hidden', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, gap: 8, backgroundColor: '#C9C4FF' },
  glint: { position: 'absolute', top: -12, bottom: -12, left: 0 },
  edge: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: H / 2, borderTopWidth: 1, borderColor: 'rgba(255,255,255,0.8)' },
  stars: { flexDirection: 'row', alignItems: 'center' },
  title: { color: INK, fontSize: 19, fontWeight: '800' },
  sub: { flex: 1, color: INK, opacity: 0.72, fontSize: 15, fontWeight: '600' },
});

const TOON_STARS: [number, number, number][] = [[18, 30, 1.5], [62, 70, 1.2], [80, 25, 1.5], [44, 22, 1], [90, 72, 1]];
const toon = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 18, paddingHorizontal: 16, borderRadius: 22, borderCurve: 'circular', backgroundColor: '#26305A', boxShadow: '0px 7px 0px #151A36' },
  tile: { width: 48, height: 48, borderRadius: 15, backgroundColor: '#FFD23F', boxShadow: '0px 4px 0px #D9A21B', alignItems: 'center', justifyContent: 'center' },
  title: { color: '#FFFFFF', fontSize: 20, fontWeight: '900' },
  sub: { color: '#C9D0EE', fontSize: 14, fontWeight: '700' },
});
