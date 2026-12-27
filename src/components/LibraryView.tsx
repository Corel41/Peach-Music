// Library view (23/12, approved mock): the order, the layout and "downloaded only", with a small copy of the library
// that rearranges as you choose, so the result is seen before the sheet is closed.
import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useT } from '../i18n';
import type { LibraryLayout } from '../theme/types';
import { Text } from './T';
import { Piece, PopSwitch, PopWords, type PopLook } from './kit/Popup';

export type ViewItem = { key: string; title: string; sub: string; thumb?: string; icon?: React.ComponentProps<typeof Piece>['icon']; bg?: string };
type Sort = 'recents' | 'alpha';
type Box = { x: number; y: number; w: number; c: number }; // place, width and the cover's size
const H = 264;

function place(i: number, layout: LibraryLayout, W: number): Box {
  if (layout === 'list') return { x: 0, y: i * 60, w: W, c: 46 };
  const n = layout === 'covers3' ? 3 : 2;
  const w = (W - 10 * (n - 1)) / n;
  const x = (i % n) * (w + 10);
  if (layout === 'columns') return { x, y: Math.floor(i / 2) * 68, w, c: 46 };
  return { x, y: Math.floor(i / n) * (w + 10), w, c: w };
}

function Cell({ it, at, box, layout, look, i }: { it: ViewItem; at: number; box: Box; layout: LibraryLayout; look: PopLook; i: number }) {
  const reduced = useReducedMotion();
  const x = useSharedValue(box.x);
  const y = useSharedValue(box.y);
  const o = useSharedValue(at < 0 ? 0 : 1);
  const covers = layout === 'covers2' || layout === 'covers3';
  useEffect(() => {
    const T = { duration: reduced ? 0 : 420, easing: Easing.bezier(0.22, 1, 0.36, 1) };
    if (at >= 0) {
      x.set(withTiming(box.x, T));
      y.set(withTiming(box.y, T));
    }
    o.set(withTiming(at < 0 ? 0 : 1, { duration: 200 }));
  }, [at, box.x, box.y, o, reduced, x, y]);
  const st = useAnimatedStyle(() => ({ opacity: o.get(), transform: [{ translateX: x.get() }, { translateY: y.get() }] }));
  return (
    <Animated.View style={[styles.cell, { width: box.w }, !covers && { padding: 6 }, layout === 'columns' && { backgroundColor: look.fill, borderRadius: 18 }, st]}>
      <Piece uri={it.thumb} icon={it.icon} bg={it.bg} size={box.c} i={i} look={look} r={covers ? 18 : 13} />
      {covers ? null : (
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ color: look.ink, fontSize: 15, fontWeight: '600' }}>{it.title}</Text>
          <Text numberOfLines={1} style={{ color: look.soft, fontSize: 13, marginTop: 1 }}>{it.sub}</Text>
        </View>
      )}
    </Animated.View>
  );
}

export function LibraryViewBody({ look, items, has, sort: sort0, layout: layout0, only: only0, onSort, onLayout, onOnly }: {
  look: PopLook; items: ViewItem[]; has: (key: string) => boolean; sort: Sort; layout: LibraryLayout; only: boolean;
  onSort: (s: Sort) => void; onLayout: (l: LibraryLayout) => void; onOnly: (v: boolean) => void;
}) {
  const t = useT();
  const [sort, setSort] = useState(sort0);
  const [layout, setLayout] = useState(layout0);
  const [only, setOnly] = useState(only0);
  const [W, setW] = useState(0);
  let list = only ? items.filter((i) => has(i.key)) : items;
  if (sort === 'alpha') list = [...list].sort((a, b) => a.title.localeCompare(b.title));
  const order = list.slice(0, 9).map((i) => i.key);
  // the cells stay the same ones while they move; the pool is whatever either order shows
  const [pool, setPool] = useState(order);
  const missing = order.filter((k) => !pool.includes(k));
  if (missing.length) setPool([...pool, ...missing]);
  const byKey = new Map(items.map((i) => [i.key, i] as const));
  return (
    <View style={{ paddingBottom: 14 }}>
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))} style={{ height: H, marginTop: 18, marginHorizontal: 20, overflow: 'hidden' }}>
        {W
          ? pool.map((k, i) => {
              const it = byKey.get(k);
              const at = order.indexOf(k);
              return it ? <Cell key={k} it={it} at={at} box={place(Math.max(0, at), layout, W)} layout={layout} look={look} i={i} /> : null;
            })
          : null}
        {W && !order.length ? <Text style={{ color: look.soft, fontSize: 15, textAlign: 'center', marginTop: 100 }}>{t('lib.noResults')}</Text> : null}
        <LinearGradient colors={[`${look.sheet}00`, look.sheet]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 64 }} />
      </View>
      <PopWords look={look} items={[{ id: 'recents', label: t('popup.myOrder') }, { id: 'alpha', label: t('lib.az') }]} value={sort} onChange={(v: Sort) => (setSort(v), onSort(v))} style={{ paddingHorizontal: 14, marginTop: 4 }} />
      <PopWords
        look={look}
        items={[{ id: 'columns', label: t('popup.tiles') }, { id: 'list', label: t('popup.rows') }, { id: 'covers2', label: t('popup.big') }, { id: 'covers3', label: t('popup.small') }]}
        value={layout}
        onChange={(v: LibraryLayout) => (setLayout(v), onLayout(v))}
        style={{ paddingHorizontal: 14 }}
      />
      <PopSwitch look={look} label={t('lib.onlyDownloaded')} value={only} onChange={(v) => (setOnly(v), onOnly(v))} />
    </View>
  );
}
const styles = StyleSheet.create({ cell: { position: 'absolute', left: 0, top: 0, flexDirection: 'row', alignItems: 'center', gap: 12 } });
