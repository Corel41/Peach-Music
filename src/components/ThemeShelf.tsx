// The theme shelf at the top of Settings › Appearance (23/12, Tyson; approved mock: theme-picker-a). Pictures of Home in
// each style, side by side: swipe through them, or tap a small picture below to jump. Swiping only looks; the button
// puts the style on. A style redraws the whole app, so changing it on every swipe would stutter.
//  - the pictures are screenshots of the app with made-up songs (assets/themes, light and dark), so a swipe draws nothing
//    heavy. A new style needs an entry in SHELF and two pictures
//  - children = the options of the style in use. They stay mounted while another style is looked at, only hidden
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, Platform, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { interpolate, useAnimatedReaction, useAnimatedScrollHandler, useAnimatedStyle, useReducedMotion, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Text } from './T';
import { Tap } from './Tap';
import { useScreenSize } from './ScreenSize';
import { hapticTick } from './haptics';
import { beforeGlass } from './GlassWarning';
import { useTheme } from '../theme/ThemeProvider';
import { isLightBg } from '../theme/accents';
import { useT } from '../i18n';
import type { Theme } from '../theme/types';

type Style = Theme['style'];
const SHELF: { id: Style; name: string; light: number; dark: number }[] = [
  { id: 'glass', name: 'Glass', light: require('../../assets/themes/glass-light.webp'), dark: require('../../assets/themes/glass-dark.webp') },
];
const RATIO = 1039 / 480;
const GAP = 16;

const Card = React.memo(function Card({ i, x, step, w, src, on, ring, line, label, onPress }: {
  i: number; x: { value: number }; step: number; w: number; src: number; on: boolean; ring: string; line: string; label: string; onPress: (i: number) => void;
}) {
  const st = useAnimatedStyle(() => {
    const d = Math.min(1, Math.abs(x.value / step - i));
    return { opacity: 1 - 0.45 * d, transform: [{ scale: interpolate(d, [0, 1], [1, 0.88]) }] };
  });
  const radius = Math.round(w * 0.145);
  return (
    <Animated.View style={[{ width: step, alignItems: 'center' }, st]}>
      <Tap kind="card" radius={radius} onPress={() => onPress(i)} accessibilityLabel={label} style={{ width: w, height: Math.round(w * RATIO), borderRadius: radius }}>
        <Image source={src} resizeMode="cover" fadeDuration={0} style={{ width: '100%', height: '100%', borderRadius: radius, borderWidth: StyleSheet.hairlineWidth, borderColor: line }} />
      </Tap>
      {on ? <View pointerEvents="none" style={{ position: 'absolute', top: -6, width: w + 12, height: Math.round(w * RATIO) + 12, borderRadius: radius + 6, borderCurve: 'continuous', borderWidth: 3, borderColor: ring }} /> : null}
    </Animated.View>
  );
});

// room = the height between the page header and the dock: the large pictures shrink so that the small ones stay in view
export function ThemeShelf({ bleed, room, dark, children }: { bleed: number; room: number; dark: boolean; children: React.ReactNode }) {
  const { theme, setStyle } = useTheme();
  const t = useT();
  const { width, height } = useScreenSize();
  const reduced = useReducedMotion();
  const pop = theme.style === 'pop';
  const { text, textSecondary, border, bg } = theme.colors;
  const now = Math.max(0, SHELF.findIndex((s) => s.id === theme.style));
  const [mid, setMid] = useState(now); // the style being looked at
  const view = Math.min(width, 520); // the page's own width
  const w = height > width ? Math.round(Math.min(180, Math.max(112, (room - 192) / RATIO))) : 130;
  const step = w + GAP;
  const side = (view - step) / 2;
  const list = useRef<Animated.ScrollView>(null);
  const x = useSharedValue(now * step);
  const onScroll = useAnimatedScrollHandler((e) => {
    x.value = e.contentOffset.x;
  });
  // the pictures changed size (the phone was turned, or a style with a taller dock): the old scroll position now points at
  // another style until the list has been moved, so what it reports in that moment is not a choice
  const sized = useRef({ step, view, at: 0 });
  if (sized.current.step !== step || sized.current.view !== view) sized.current = { step, view, at: Date.now() };
  const midRef = useRef(mid);
  midRef.current = mid;
  // the list can also be pushed aside just before the new size gets here: a change that recent is taken back too
  const before = useRef({ i: mid, at: 0 });
  const look = useCallback((i: number) => {
    if (Date.now() - sized.current.at < 700) return;
    before.current = { i: midRef.current, at: Date.now() };
    setMid(i);
    hapticTick();
  }, []);
  useAnimatedReaction(
    () => Math.max(0, Math.min(SHELF.length - 1, Math.round(x.value / step))),
    (i, was) => {
      if (was != null && i !== was) scheduleOnRN(look, i);
    },
    [step]
  );
  const go = useCallback((i: number, animated = true) => list.current?.scrollTo({ x: i * step, animated: animated && !reduced }), [step, reduced]);
  // the same style stays in the middle; again once the new layout is certainly in place
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const keep = Date.now() - before.current.at < 350 ? before.current.i : midRef.current;
    if (keep !== midRef.current) setMid(keep);
    const put = () => go(keep, false);
    put();
    const a = setTimeout(put, 80);
    const b = setTimeout(put, 400);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, [step, view]); // eslint-disable-line react-hooks/exhaustive-deps
  const start = useMemo(() => ({ x: now * step, y: 0 }), []); // eslint-disable-line react-hooks/exhaustive-deps

  const nameOf = (i: number) => SHELF[i].name || t(SHELF[i].id === 'minimal' ? 'settings.playerMinimal' : 'studio.kind.default');
  const inUse = mid === now;
  const paper = isLightBg(bg) ? '#FFFFFF' : '#111111';
  const btn = { height: 44, borderRadius: pop ? 12 : 22, borderCurve: 'continuous' as const, alignItems: 'center' as const, justifyContent: 'center' as const };

  return (
    <>
      <View style={{ marginHorizontal: -bleed, marginTop: 14 }}>
        <Animated.ScrollView
          ref={list}
          horizontal
          showsHorizontalScrollIndicator={false}
          decelerationRate="fast"
          snapToInterval={step}
          contentOffset={start}
          onLayout={Platform.OS === 'ios' ? undefined : () => midRef.current && go(midRef.current, false)}
          onScroll={onScroll}
          scrollEventThrottle={16}
          contentContainerStyle={{ paddingHorizontal: side, paddingVertical: 10 }}
        >
          {SHELF.map((s, i) => (
            <Card key={s.id} i={i} x={x} step={step} w={w} src={dark ? s.dark : s.light} on={i === now} ring={text} line={border} label={nameOf(i)} onPress={go} />
          ))}
        </Animated.ScrollView>
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 6 }}>
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={{ color: text, fontSize: 20, fontWeight: '800' }}>{nameOf(mid)}</Text>
          <Text numberOfLines={2} style={{ color: textSecondary, fontSize: 13, lineHeight: 17, minHeight: 34, marginTop: 2 }}>
            {t(`studio.kindHint.${SHELF[mid].id}` as never)}
          </Text>
        </View>
        <Tap
          kind="button"
          radius={btn.borderRadius}
          haptic="light"
          disabled={inUse}
          onPress={() => (SHELF[mid].id === 'glass' ? beforeGlass(() => setStyle('glass')) : setStyle(SHELF[mid].id))}
          accessibilityState={{ selected: inUse, disabled: inUse }}
          style={[btn, { minWidth: 112, maxWidth: 160, paddingHorizontal: 16 }, inUse ? { borderWidth: 1.5, borderColor: textSecondary } : { backgroundColor: text }]}
        >
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ color: inUse ? textSecondary : paper, fontSize: 15, fontWeight: '800' }}>
            {inUse ? t('studio.inUse') : t('studio.use', { name: nameOf(mid) })}
          </Text>
        </Tap>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -bleed, marginTop: 6 }} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingHorizontal: bleed - 5, paddingTop: 6 }}>
        {SHELF.map((s, i) => (
          <Tap key={s.id} kind="button" radius={10} onPress={() => go(i)} accessibilityRole="radio" accessibilityState={{ selected: i === mid }} accessibilityLabel={nameOf(i)} style={{ width: 44, alignItems: 'center', paddingBottom: 6 }}>
            <Image source={dark ? s.dark : s.light} resizeMode="cover" fadeDuration={0} style={{ width: 32, height: 69, borderRadius: 7, borderWidth: StyleSheet.hairlineWidth, borderColor: border, opacity: i === mid ? 1 : 0.55, transform: [{ scale: i === mid ? 1.1 : 1 }] }} />
            <View style={{ width: 7, height: 7, borderRadius: 3.5, marginTop: 9, backgroundColor: i === now ? text : 'transparent' }} />
          </Tap>
        ))}
      </ScrollView>

      <View style={inUse ? undefined : { display: 'none' }}>{children}</View>
    </>
  );
}
