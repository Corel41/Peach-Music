// Edit Home (23/12, Tyson's approved mock "Edit Home B"): Home in miniature. Every section is drawn small in its own
// form, with the covers that Home has right now (only what is already on the phone: nothing is fetched here).
//   - drag the handle to move a section; the eye hides it; hidden ones wait in a list below
// The rows are placed by the UI thread from `order`; React only hears about the new order when the finger lets go.
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { LinearGradient } from 'expo-linear-gradient';
import { mono } from '../theme/skin';
import { Ionicons } from '@expo/vector-icons';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedReaction, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Text } from './T';
import { Tap } from './Tap';
import { SmartImage } from './Cover';
import { FrostFill } from './kit/FrostFill';
import { hapticSnap, hapticTick } from './haptics';
import { useT } from '../i18n';
import { useTheme } from '../theme/ThemeProvider';
import { EASE_OUT } from '../theme/motion';
import { popMode } from '../theme/pop';
import { cacheGet, getPlaylists, getRecent, getTopArtists } from '../data/db';
import { artistRefKey, type ArtistRef, type TrendingData } from '../data/homeData';
import { defaultTheme } from '../theme/defaultTheme';
import type { HomeSection } from '../theme/types';

const H: Record<HomeSection, number> = { myPlaylists: 78, recent: 70, moments: 72, trending: 78, topArtists: 66, recommended: 72, playlistPicks: 74 };
const OFF_H = 48;
const GAP = 8;
const TOP = 12; // the board's own padding
const MID = 52; // between the board and the hidden rows: holds the word "Hidden"

type Covers = Record<HomeSection, (string | undefined)[]>;
function readCovers(region: string, range: string): Covers {
  const recent = getRecent(12).map((r) => r.thumb);
  const tops = getTopArtists(30, 6);
  const trend = cacheGet<TrendingData | null>(`home:trending:${region}:${range}`)?.value?.songs?.map((s) => s.thumb);
  const picks = (cacheGet<{ cards?: { thumb?: string }[] }[][]>('home:picks')?.value ?? []).flat().flatMap((s) => (s?.cards ?? []).map((c) => c.thumb));
  return {
    myPlaylists: getPlaylists().map((p) => p.thumb),
    recent,
    moments: [],
    trending: trend ?? [],
    topArtists: tops.map((a) => cacheGet<ArtistRef>(artistRefKey(a.artist.split(',')[0]))?.value.thumb ?? a.seed.thumb),
    recommended: tops.map((a) => a.seed.thumb),
    playlistPicks: picks,
  };
}

const Pic = ({ url, s, r, fill, bg }: { url?: string; s: number; r: number; fill?: boolean; bg: string }) => (
  <View style={[{ width: s, height: s, borderRadius: r, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: bg }, fill && { flex: 1 }]}>
    {url ? <SmartImage url={url} size={120} style={StyleSheet.absoluteFill} /> : null}
  </View>
);

// One section drawn small
const Mini = React.memo(function Mini({ s, covers, block, bar, text }: { s: HomeSection; covers: (string | undefined)[]; block: string; bar: string; text: string }) {
  const line = (w: number, c = bar) => <View style={{ width: w, height: 5, borderRadius: 2.5, backgroundColor: c, flexShrink: 1 }} />;
  const row = (n: number) => Array.from({ length: n }, (_, i) => i);
  if (s === 'myPlaylists')
    return (
      <View style={{ gap: 5 }}>
        {[0, 1].map((r) => (
          <View key={r} style={{ flexDirection: 'row', gap: 5 }}>
            {[0, 1].map((c) => (
              <View key={c} style={[styles.chip, { backgroundColor: block }]}>
                <Pic url={covers[r * 2 + c]} s={18} r={4} bg={bar} />
                {line([38, 46, 30, 42][r * 2 + c])}
              </View>
            ))}
          </View>
        ))}
      </View>
    );
  if (s === 'moments')
    return (
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {(
          [
            ['#FFB547', '#C2410C'],
            ['#3D3B8E', '#14123A'],
          ] as const
        ).map((g, i) => (
          <LinearGradient key={i} colors={[mono(g[0]), mono(g[1])]} style={{ flex: 1, height: 46, borderRadius: 8, padding: 9, gap: 6 }}>
            {line(i ? 36 : 44, '#FFFFFF')}
            {line(i ? 48 : 28, 'rgba(255,255,255,0.6)')}
          </LinearGradient>
        ))}
      </View>
    );
  if (s === 'trending')
    return (
      <View style={{ gap: 5 }}>
        {[0, 1].map((r) => (
          <View key={r} style={{ flexDirection: 'row', gap: 10 }}>
            {[0, 1].map((c) => (
              <View key={c} style={{ flex: 1, height: 24, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={{ width: 9, color: text, fontSize: 11, lineHeight: 14, fontWeight: '700' }}>{r * 2 + c + 1}</Text>
                <Pic url={covers[r * 2 + c]} s={20} r={4} bg={block} />
                {line([40, 32, 34, 44][r * 2 + c])}
              </View>
            ))}
          </View>
        ))}
      </View>
    );
  if (s === 'topArtists')
    return (
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {row(5).map((i) => (
          <Pic key={i} url={covers[i]} s={40} r={20} bg={block} />
        ))}
      </View>
    );
  if (s === 'recommended') // one big card and the edge of the next
    return (
      <View style={{ flexDirection: 'row', gap: 6 }}>
        <View style={{ flex: 1, height: 46, borderRadius: 9, backgroundColor: block, flexDirection: 'row', alignItems: 'center', gap: 9, paddingLeft: 5 }}>
          <Pic url={covers[0]} s={36} r={6} bg={bar} />
          <View style={{ gap: 6, flexShrink: 1 }}>
            {line(78)}
            {line(52)}
          </View>
        </View>
        <Pic url={covers[1]} s={46} r={9} bg={block} />
      </View>
    );
  if (s === 'playlistPicks')
    return (
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {row(2).map((i) => (
          <Pic key={i} url={covers[i]} s={48} r={9} fill bg={block} />
        ))}
      </View>
    );
  return (
    <View style={{ flexDirection: 'row', gap: 6, overflow: 'hidden' }}>
      {row(6).map((i) => (
        <Pic key={i} url={covers[i]} s={44} r={8} bg={block} />
      ))}
    </View>
  );
});

type Spots = { order: SharedValue<string[]>; held: SharedValue<string | null> };
const topOf = (order: string[], id: string) => {
  'worklet';
  let y = TOP;
  for (const s of order) {
    if (s === id) return y;
    y += H[s as HomeSection] + GAP;
  }
  return y;
};

function Row({ s, sh, offTop, off, onDrop, onFlip, covers, look, name }: { s: HomeSection; sh: Spots; offTop: number; off: boolean; onDrop: (order: string[]) => void; onFlip: () => void; covers: (string | undefined)[]; look: Look; name: string }) {
  const t = useT();
  const reduced = useReducedMotion();
  const { order, held } = sh;
  const y = useSharedValue(off ? offTop : topOf(order.get(), s));
  const from = useSharedValue(0);
  const up = useSharedValue(0); // 1 while it is held
  const settle = (to: number) => {
    'worklet';
    y.value = reduced ? to : withTiming(to, { duration: 240, easing: EASE_OUT });
  };
  useAnimatedReaction(
    () => (off ? offTop : topOf(order.value, s)),
    (to, was) => {
      if (was === null || to === was || held.value === s) return;
      settle(to);
    },
    [off, offTop]
  );
  // hidden or shown again: React changes `off`, the row glides to its new place
  useEffect(() => {
    settle(off ? offTop : topOf(order.get(), s));
  }, [off, offTop]); // eslint-disable-line react-hooks/exhaustive-deps
  const pan = usePanGesture({
    enabled: !off,
    activeOffsetY: [-2, 2],
    onActivate: () => {
      'worklet';
      if (held.value) return;
      held.value = s;
      from.value = topOf(order.value, s);
      up.value = withTiming(1, { duration: 120 });
      scheduleOnRN(hapticSnap);
    },
    onUpdate: (e) => {
      'worklet';
      if (held.value !== s) return;
      const at = from.value + e.translationY;
      y.value = at;
      // the place whose top is nearest to where the row is held
      const rest = order.value.filter((i) => i !== s);
      let n = 0;
      let top = TOP;
      let best = Math.abs(at - TOP);
      for (let i = 0; i < rest.length; i++) {
        top += H[rest[i] as HomeSection] + GAP;
        const d = Math.abs(at - top);
        if (d < best) {
          best = d;
          n = i + 1;
        }
      }
      if (n === order.value.indexOf(s)) return;
      const next = [...rest];
      next.splice(n, 0, s);
      order.value = next;
      scheduleOnRN(hapticTick);
    },
    onFinalize: () => {
      'worklet';
      if (held.value !== s) return;
      held.value = null;
      up.value = withTiming(0, { duration: 180 });
      settle(topOf(order.value, s));
      scheduleOnRN(onDrop, order.value);
    },
  });
  const place = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }], zIndex: up.value > 0 ? 5 : 1 }));
  const lift = useAnimatedStyle(() => ({ opacity: up.value }));
  return (
    <Animated.View style={[{ position: 'absolute', left: 0, right: 0, top: 0, height: off ? OFF_H : H[s], flexDirection: 'row', alignItems: 'center' }, place]}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: 14, borderCurve: 'continuous', top: -4, bottom: -4, backgroundColor: look.lift, boxShadow: '0px 8px 22px rgba(0,0,0,0.28)' }, look.edge, lift]} />
      {off ? (
        <Text numberOfLines={1} style={{ flex: 1, paddingLeft: 12, color: look.soft, fontSize: 15, fontWeight: '500' }}>{name}</Text>
      ) : (
        <View style={{ flex: 1, minWidth: 0, paddingHorizontal: 12, overflow: 'hidden' }}>
          <Text numberOfLines={1} style={{ color: look.text, fontSize: 12.5, lineHeight: 17, fontWeight: '600', marginBottom: 4 }}>{name}</Text>
          <Mini s={s} covers={covers} block={look.block} bar={look.bar} text={look.text} />
        </View>
      )}
      <Tap kind="row" radius={12} haptic="select" onPress={onFlip} accessibilityRole="switch" accessibilityState={{ checked: !off }} accessibilityLabel={name} style={styles.side}>
        <Ionicons name={off ? 'eye-off-outline' : 'eye-outline'} size={21} color={off ? look.soft : look.text} />
      </Tap>
      {off ? null : (
        <GestureDetector gesture={pan}>
          <View
            collapsable={false}
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel={t('home.edit.move', { name })}
            accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
            onAccessibilityAction={(e) => {
              const o = [...order.get()];
              const i = o.indexOf(s);
              const j = i + (e.nativeEvent.actionName === 'increment' ? -1 : 1);
              if (j < 0 || j >= o.length) return;
              [o[i], o[j]] = [o[j], o[i]];
              order.value = o;
              onDrop(o);
            }}
            style={[styles.side, { height: H[s] }]}
          >
            <Svg width={20} height={20}>
              <Path d="M3 7H17M3 13H17" stroke={look.soft} strokeWidth={1.8} strokeLinecap="round" />
            </Svg>
          </View>
        </GestureDetector>
      )}
    </Animated.View>
  );
}

type Look = { text: string; soft: string; block: string; bar: string; lift: string; edge?: object };

export const useHomeReset = () => {
  const { setHome } = useTheme();
  return () => setHome({ sections: defaultTheme.home.sections, hidden: defaultTheme.home.hidden });
};
export function HomeResetButton() {
  const { theme } = useTheme();
  const t = useT();
  const reset = useHomeReset();
  return (
    <Tap kind="row" radius={12} haptic="select" onPress={reset} hitSlop={6} style={{ height: 44, justifyContent: 'center' }}>
      <Text style={{ color: theme.colors.accentText, fontSize: 15, fontWeight: '700' }}>{t('home.edit.reset')}</Text>
    </Tap>
  );
}

// bare: inside the sheet that Home's three lines open. It has its own title, so Reset sits beside the hint
export function EditHome({ bare }: { bare?: boolean }) {
  const { theme, setHome } = useTheme();
  const t = useT();
  const { sections, hidden, trendingRegion, trendingRange } = theme.home;
  const C = theme.colors;
  const dark = C.glassTint === 'dark';
  const pop = theme.style === 'pop';
  const shown = sections.filter((s) => !hidden.includes(s));
  const off = sections.filter((s) => hidden.includes(s));
  const [covers] = useState(() => readCovers(trendingRegion, trendingRange));
  const order = useSharedValue<string[]>(shown);
  const held = useSharedValue<string | null>(null);
  const key = shown.join();
  useEffect(() => {
    if (order.get().join() !== key) order.value = key ? key.split(',') : [];
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const look = useMemo<Look>(
    () => ({
      text: C.text,
      soft: C.textSecondary,
      block: dark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.08)',
      bar: dark ? 'rgba(255,255,255,0.38)' : 'rgba(0,0,0,0.26)',
      lift: pop ? '#FFFFFF' : C.surface,
      edge: pop ? { borderWidth: Math.min(popMode.line, 2.5), borderColor: popMode.ink } : undefined,
    }),
    [C, dark, pop]
  );
  const board = shown.reduce((h, s) => h + H[s] + GAP, TOP * 2 - GAP);
  const drop = (next: string[]) => setHome({ sections: [...(next as HomeSection[]), ...off] });
  const flip = (s: HomeSection) => setHome(hidden.includes(s) ? { hidden: hidden.filter((h) => h !== s) } : { hidden: [...hidden, s] });
  return (
    <View style={bare ? { paddingHorizontal: 16, paddingBottom: 8 } : { paddingTop: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: bare ? 6 : 12 }}>
        <Text style={{ flex: 1, color: C.textSecondary, fontSize: 14 }}>{t('home.edit.drag', { n: shown.length })}</Text>
        {bare && <HomeResetButton />}
      </View>
      <View style={{ height: board + (off.length ? MID + off.length * OFF_H : 0), marginRight: -8 }}>
        {shown.length > 0 && (
          <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 92, top: 0, height: board }}>
            <FrostFill radius={20} />
          </View>
        )}
        {off.length > 0 && <Text style={{ position: 'absolute', left: 12, top: board + 24, color: C.textSecondary, fontSize: 13, fontWeight: '600' }}>{t('home.edit.hidden')}</Text>}
        {/* a fixed order of children: reordering only moves them, nothing is rebuilt */}
        {defaultTheme.home.sections.filter((s) => sections.includes(s)).map((s) => (
          <Row key={s} s={s} sh={{ order, held }} off={hidden.includes(s)} offTop={board + MID + off.indexOf(s) * OFF_H} onDrop={drop} onFlip={() => flip(s)} covers={covers[s]} look={look} name={t(`home.section.${s}`)} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: { flex: 1, height: 25, borderRadius: 6, flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 3, paddingRight: 6 },
  side: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
});
