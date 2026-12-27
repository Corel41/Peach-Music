import { SnowLayer } from './kit/ToonSnow';
// 11/12 (Tyson): the bar is redrawn after the Dot / Material mocks — a pill that holds every tab, Search included (the
// small Search bar above it is gone). The chosen tab opens out: a filled pill with the tab's name sliding out beside
// its glyph, the other tabs move aside. Only transforms and opacity change (nothing is resized), the bubble stays.
// Dock kiểu ZYX (Cài đặt → Kiểu dock → ZYX), dựng theo trang thử "ZYX – Dock ZYX":
//  - thanh tab kính bo góc vuông (không phải viên thuốc như Apple Music), vệt chọn trượt dưới tab đang mở
//  - bên phải: bong bóng mini player cố định (ảnh bìa đúc trong khối kính — giống bong bóng của dock Bar)
//      chạm = mở player (player nở ra từ bong bóng) · giữ ~0,45s = phát / dừng (rung nhẹ)
//      chưa có bài: bong bóng kính trong suốt có nốt nhạc, chạm = mở Tìm kiếm
//  - phía trên, giữa dock: thanh "Search" nhỏ kiểu màn hình chính iOS — chạm = sang trang Tìm kiếm + bật bàn phím
//  - dock và thanh Search luôn hiện đủ, không thu khi cuộn
// Chỉ dùng khi màn hình dọc; xoay ngang thì App dùng lại dock dạng thanh dọc
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Text } from './T';
import Animated, { interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, type SharedValue } from 'react-native-reanimated';
import { skinMode, toonEdge, solidChrome, isMinimal, mono } from '../theme/skin';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeProvider';
import { useT } from '../i18n';
import { TabId } from '../theme/types';
import { DockGlyph } from './DockIcons';
import { Tap } from './Tap';
import { SmartImage } from './Cover';
import { PlayPauseGlyph, SkipGlyph } from './PlayerIcons';
import { LABELS } from './FloatingDock';
import { ArtSlab, GlassFill, glassShadow, hasLiquidGlass, solidShadow } from './Glass';
import { usePlayerPick, ViewRef } from '../player/PlayerProvider';
import { FADE_LAND, playerOrigin, playerProgress, prewarmPlayer } from './PlayerTransition';
import { hapticSnap } from './haptics';
import { requestSearchFocus } from '../screens/searchFocus';

// M: lề hai bên · H: cao dock · R: bo góc dock · B: cỡ bong bóng · GAP: khe dock ↔ bong bóng
// SH: cao thanh Search · SGAP: khe thanh Search ↔ dock
// 11/12 (Tyson): the bar spans the screen and the mini player is a pill above it, as in the Apple Music dock
// SH / SGAP now measure that pill and the gap under it (they used to be the small Search bar)
export const ZX = { M: 14, H: 66, R: 33, B: 66, GAP: 10, SH: 54, SGAP: 8 };
export const zxBottom = (insetBottom: number) => Math.max(14, insetBottom - 8);
// Phần cuối trang cần chừa để mục cuối kéo lên được khỏi dock + thanh Search
export const zxEndPadding = (insetBottom: number) => zxBottom(insetBottom) + ZX.H + ZX.SGAP + ZX.SH + 12 - insetBottom;

const SNAP = { stiffness: 420, damping: 32, mass: 1 };
const SQUISH = { stiffness: 600, damping: 28, mass: 1 };
const HOLD_MS = 450;

type Tab = Exclude<TabId, 'player'>;
// Inside the open tab: glyph size, the gap to the name, the room left at both ends
const GLYPH = 25;
const NAME_GAP = 8;
const NAME_PAD = 18;

export function ZyxDock({ active, onChange, onOpenPlayer, hidden }: { active: TabId; onChange: (t: TabId) => void; onOpenPlayer: () => void; hidden: boolean }) {
  const { theme } = useTheme();
  const t = useT();
  const light = theme.colors.glassTint !== 'dark';
  // Rim light only with real Liquid Glass (iOS 26+), which draws its own edge light; self-drawn glass has none (27/11: setting removed)
  const noRim = !hasLiquidGlass;
  const insets = useSafeAreaInsets();
  const { width: W } = useWindowDimensions();
  const reduced = useReducedMotion();
  const { M, H, R, B, GAP, SH, SGAP } = ZX;
  const bottom = zxBottom(insets.bottom);
  const labels = theme.dock.labels;
  const { text, accent, accentText } = theme.colors;

  const tabs = theme.dock.items.filter((i): i is Tab => i !== 'player');
  const n = Math.max(1, tabs.length);
  const dockW = W - M * 2;
  const PAD = 6;
  const inner = dockW - PAD * 2;
  // wa: the open tab is as wide as the longest name needs · ws: the closed tabs share the rest evenly (23/12, Tyson: the
  // open tab used to take all that was left, so a short name like Live sat at the left of a half empty pill)
  const [nameW, setNameW] = useState<Record<string, number>>({});
  const onName = useCallback((label: string, w: number) => setNameW((m) => (Math.abs((m[label] ?? 0) - w) < 1 ? m : { ...m, [label]: w })), []);
  const widthOf = (id: Tab) => nameW[t(LABELS[id])] ?? t(LABELS[id]).length * 8.3; // a guess until the text is measured
  const longest = Math.max(0, ...tabs.map(widthOf));
  const wa = Math.round(Math.min(inner - Math.min(50, inner / (n + 1.2)) * (n - 1), GLYPH + NAME_GAP + longest + NAME_PAD * 2));
  const ws = (inner - wa) / Math.max(1, n - 1);
  const tw = ws;
  const idx = tabs.indexOf(active as Tab);

  // ---- vệt chọn trượt dưới tab đang mở (mở player / tìm kiếm thì giữ chỗ tab cũ)
  const lastIdx = useRef(Math.max(0, idx));
  if (idx >= 0) lastIdx.current = idx;
  // sel: the open tab as a number that glides from the old tab to the new one; everything in the bar is placed from it
  const sel = useSharedValue(lastIdx.current);
  useEffect(() => {
    sel.value = reduced ? lastIdx.current : withSpring(lastIdx.current, SNAP);
  }, [idx]); // eslint-disable-line react-hooks/exhaustive-deps
  const pillStyle = useAnimatedStyle(() => ({ transform: [{ translateX: sel.value * tw }] }));

  // ---- nhấn: phản hồi ngay lúc chạm
  const bubblePress = useSharedValue(1);
  const searchPress = useSharedValue(1);
  const squish = (sv: typeof bubblePress, k: number) => ({
    in: () => (sv.value = withSpring(reduced ? 1 : k, SQUISH)),
    out: () => (sv.value = withSpring(1, SQUISH)),
  });
  const bubbleSq = squish(bubblePress, 0.93);
  const searchSq = squish(searchPress, 0.95);
  const bubbleStyle = useAnimatedStyle(() => ({ transform: [{ scale: bubblePress.value }] }));
  const searchStyle = useAnimatedStyle(() => ({ transform: [{ scale: searchPress.value }] }));

  // ---- theo độ mở của player: dock + thanh Search trượt xuống, bong bóng mờ đi ngay (player nở ra từ chính nó)
  const pp = playerProgress;
  const sink = bottom + H + SGAP + SH + 24;
  const barsOut = useAnimatedStyle(() => ({
    opacity: interpolate(pp.value, [0, 0.7], [1, 0], 'clamp'),
    transform: [{ translateY: interpolate(pp.value, [0, 1], [0, sink]) }],
  }));
  // Bong bóng thật tắt hẳn ngay khi player bắt đầu mở và chỉ hiện lại khi ảnh bìa đã đáp đúng chỗ (pp ≈ 0):
  // trước đây nó hiện dần từ pp 0,22 trong lúc ảnh bìa còn đang bay → thấy hai ảnh cùng lúc ("dư ảnh")
  // ...và trong đoạn cuối (pp < FADE_LAND) bong bóng thật đã nằm sẵn bên dưới để lớp hiệu ứng mờ dần lộ nó ra (Rect.fade)
  const bubbleOut = useAnimatedStyle(() => ({ opacity: pp.value < FADE_LAND ? 1 : 0 }));

  // ---- bong bóng mini player
  const { track, togglePlay, isPlaying, next } = usePlayerPick('track', 'togglePlay', 'isPlaying', 'next');
  const artRef = useRef<ViewRef>(null);
  const miniOut = useAnimatedStyle(() => ({ opacity: interpolate(pp.value, [0, 0.12], [1, 0], 'clamp') }));
  const openFromMini = () => {
    artRef.current?.measureInWindow((ax, ay, aw, ah) => {
      bubbleRef.current?.measureInWindow((x, y, w, h) => {
        if (w > 0 && aw > 0) playerOrigin.current = { x, y, w, h, r: h / 2, art: { x: ax, y: ay, w: aw, h: ah, r: 9 } };
        else if (aw > 0) playerOrigin.current = { x: ax, y: ay, w: aw, h: ah, r: 9 };
        onOpenPlayer();
      });
    });
  };
  const bubbleRef = useRef<ViewRef>(null);
  const BR = Math.round(B * 0.3);
  const held = useRef(false);
  const openPlayer = () => {
    bubbleRef.current?.measureInWindow((x, y, w, h) => {
      // sized: player thu về đúng khung bong bóng rồi lớp hiệu ứng tắt ngay, bong bóng thật hiện lên đúng chỗ đó
      // (trước đây lớp hiệu ứng còn đọng lại ~0,6s: thấy ảnh bìa trơn không viền đè lên bong bóng, rồi giật một cái)
      if (w > 0) playerOrigin.current = { x, y, w, h, r: BR, sized: true, fade: true, art: { x, y, w, h, r: BR } };
      onOpenPlayer();
    });
  };
  const onBubblePress = () => {
    if (held.current) return; // vừa giữ để phát / dừng → không mở player
    if (track) openPlayer();
    else goSearch();
  };
  const onBubbleHold = () => {
    if (!track) return;
    held.current = true;
    hapticSnap();
    togglePlay();
  };

  const goSearch = () => {
    onChange('search');
    // no keyboard on arrival (08/12): Search opens on its discover page; tap the field to type
                void requestSearchFocus;
  };

  return (
    <View pointerEvents={hidden ? 'none' : 'box-none'} style={StyleSheet.absoluteFill}>
      <View pointerEvents="box-none" style={[styles.abs, { left: 0, right: 0, bottom, height: H + SGAP + SH + 12 }]}>
        {/* thanh tab bo góc vuông */}
        <Animated.View style={[styles.abs, { left: M, bottom: 0, width: dockW, height: H, borderRadius: R, borderCurve: 'continuous' }, glassShadow(1, light), barsOut]}>
          <GlassFill radius={R} solid={0.5} slab dock chrome noRim={noRim} />
          <Animated.View
            pointerEvents="none"
            style={[
              styles.abs,
              { left: PAD, top: PAD, width: wa, height: H - PAD * 2, borderRadius: (H - PAD * 2) / 2, borderCurve: 'circular', backgroundColor: skinMode.id ? skinMode.look.well : light ? 'rgba(0,0,0,0.075)' : 'rgba(255,255,255,0.14)' },
              skinMode.id ? { boxShadow: skinMode.look.wellShadow } : null,
              pillStyle,
            ]}
          />
          <View style={[styles.row, { left: PAD, right: PAD }]}>
            {tabs.map((id, i) => (
              <DockTab
                key={id}
                i={i}
                sel={sel}
                ws={ws}
                wa={wa}
                on={i === lastIdx.current}
                label={t(LABELS[id])}
                nameW={widthOf(id)}
                onName={onName}
                id={id}
                color={text}
                onColor={skinMode.id === 'material' || skinMode.id === 'cartoon' ? theme.colors.onAccent : accentText}
                onPress={() => onChange(id)}
              />
            ))}
          </View>
        </Animated.View>

        {/* mini player: a pill above the bar. Tap opens the player (it grows out of the pill), the buttons play / skip */}
        {track && (
          <Animated.View ref={bubbleRef} collapsable={false} style={[styles.abs, { left: M, bottom: H + SGAP, width: dockW, height: SH, borderRadius: SH / 2, borderCurve: 'continuous' }, glassShadow(1, light), miniOut, bubbleStyle]}>
            <GlassFill radius={SH / 2} solid={0.5} slab dock chrome noRim={noRim} />
            <Pressable
              testID="zyx-mini"
              accessibilityLabel={`${track.title} — ${track.artist}`}
              onPress={openFromMini}
              onPressIn={() => {
                bubbleSq.in();
                prewarmPlayer();
              }}
              onPressOut={bubbleSq.out}
              style={styles.miniRow}
            >
              <View ref={artRef} collapsable={false} style={[styles.miniArt, { backgroundColor: mono(track.color) }]}>
                {track.thumb ? <SmartImage url={track.thumb} size={96} style={StyleSheet.absoluteFill} /> : null}
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} style={{ color: text, fontSize: 15, fontWeight: '600' }}>
                  {track.title}
                </Text>
                <Text numberOfLines={1} style={{ color: theme.colors.textSecondary, fontSize: 13, marginTop: 1 }}>
                  {track.artist}
                </Text>
              </View>
              <Tap kind="button" radius={19} haptic="light" onPress={togglePlay} hitSlop={8} accessibilityLabel={t(isPlaying ? 'player.pause' : 'home.play')} style={[styles.miniBtn, (solidChrome() && !isMinimal()) ? { backgroundColor: theme.colors.accent, borderRadius: skinMode.id === 'material' || skinMode.id === 'cartoon' ? 13 : 19 } : null, skinMode.id === 'cartoon' ? { height: 34, boxShadow: `0px 3px 0px ${toonEdge(theme.colors.accent)}` } : null]}>
                <PlayPauseGlyph playing={isPlaying} size={(solidChrome() && !isMinimal()) ? 18 : 22} color={(solidChrome() && !isMinimal()) ? theme.colors.onAccent : text} />
              </Tap>
              <Tap kind="button" radius={19} haptic="light" onPress={next} hitSlop={8} accessibilityLabel={t('player.next')} style={styles.miniBtn}>
                <SkipGlyph dir="forward" size={26} color={text} />
              </Tap>
            </Pressable>
            <SnowLayer depth={0.55} />
          </Animated.View>
        )}
      </View>
    </View>
  );
}

// One tab of the bar. It is as wide as an open tab and placed by a transform: tabs after the open one are pushed right
// by the extra width. As it opens, the glyph moves from the middle of a closed tab to where glyph and name together stand
// in the middle of the pill, and the name fades and slides out of the glyph
function DockTab({ i, sel, ws, wa, on, label, nameW, onName, id, color, onColor, onPress }: { i: number; sel: SharedValue<number>; ws: number; wa: number; on: boolean; label: string; nameW: number; onName: (label: string, w: number) => void; id: Tab; color: string; onColor: string; onPress: () => void }) {
  const start = Math.max(10, (wa - GLYPH - NAME_GAP - nameW) / 2);
  const shift = start - (ws - GLYPH) / 2;
  const place = useAnimatedStyle(() => ({ transform: [{ translateX: i * ws + (wa - ws) * Math.min(1, Math.max(0, i - sel.value)) }] }));
  const glyph = useAnimatedStyle(() => ({ transform: [{ translateX: shift * Math.min(1, Math.max(0, 1 - Math.abs(sel.value - i))) }] }));
  const name = useAnimatedStyle(() => {
    const open = Math.min(1, Math.max(0, 1 - Math.abs(sel.value - i)));
    return { opacity: open * open, transform: [{ translateX: (1 - open) * -14 }] };
  });
  return (
    <Animated.View style={[{ position: 'absolute', left: 0, top: 0, bottom: 0, width: wa }, place]}>
      <Pressable testID={`zyx-tab-${id}`} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: on }} onPress={onPress} style={{ flex: 1, justifyContent: 'center' }}>
        <Animated.View style={[{ width: ws, alignItems: 'center' }, glyph]}>
          <DockGlyph id={id} size={GLYPH} color={on ? onColor : color} />
        </Animated.View>
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: start + GLYPH + NAME_GAP, top: 0, bottom: 0, width: wa - start - GLYPH - NAME_GAP - 4, justifyContent: 'center' }, name]}>
          <Text numberOfLines={1} style={{ color: onColor, fontSize: 15, fontWeight: '700' }}>
            {label}
          </Text>
        </Animated.View>
        {/* the name's own width, measured where nothing cuts it */}
        <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', left: 0, top: 0, width: 240, flexDirection: 'row', opacity: 0 }}>
          <Text numberOfLines={1} onLayout={(e) => onName(label, Math.ceil(e.nativeEvent.layout.width))} style={{ fontSize: 15, fontWeight: '700' }}>
            {label}
          </Text>
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  abs: { position: 'absolute' },
  center: { alignItems: 'center', justifyContent: 'center' },
  row: { position: 'absolute', top: 0, bottom: 0, flexDirection: 'row' },
  cell: { height: '100%', alignItems: 'center', justifyContent: 'center' },
  // 13/12 (Tyson): the cover's left side follows the pill's curve (gap (SH 54 - 38) / 2 = 8 all round, so the left
  // corners are 27 - 8 = 19); the right side keeps its small corners
  miniRow: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 8, paddingRight: 8 },
  miniArt: { width: 51, height: 38, borderRadius: 9, borderTopLeftRadius: 19, borderBottomLeftRadius: 19, overflow: 'hidden' }, // 13/12: right edge a third longer (38 → 51)
  miniBtn: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  searchRow: { height: '100%', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14 },
});
